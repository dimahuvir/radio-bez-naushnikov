package expo.modules.radiorecorder

import android.content.Context
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.BufferedInputStream
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.atomic.AtomicBoolean
import java.util.regex.Pattern

class RadioRecorderModule : Module() {
  private companion object {
    const val EXTRA_RECORDING_AFTER_TITLE_CHANGE_MS = 10_000L
  }

  private val executor = Executors.newSingleThreadExecutor()
  private val lock = Any()
  private val running = AtomicBoolean(false)
  private var task: Future<*>? = null
  private var connection: HttpURLConnection? = null
  private var currentFile: File? = null
  private var currentTitle = ""
  private var currentStation = ""
  private var startedAt = 0L

  private fun recordingsDirectory(): File {
    val context = appContext.reactContext
      ?: throw IllegalStateException("Android context недоступен")
    return File(context.filesDir, "radio-recordings")
  }

  override fun definition() = ModuleDefinition {
    Name("RadioRecorder")

    AsyncFunction("startRecording") { streamUrl: String, stationName: String ->
      synchronized(lock) {
        if (running.get()) throw IllegalStateException("Запись уже идёт")
        val directory = recordingsDirectory()
        directory.mkdirs()
        val stamp = SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(Date())
        val safeName = stationName.replace(Regex("[^A-Za-z0-9А-Яа-я _-]"), "_").trim().take(48)
        val file = File(directory, "${safeName.ifEmpty { "radio" }}-$stamp.mp3")
        currentFile = file
        currentTitle = ""
        currentStation = stationName
        startedAt = System.currentTimeMillis()
        running.set(true)
        task = executor.submit { capture(streamUrl, file) }
        mapOf("uri" to file.toURI().toString())
      }
    }

    AsyncFunction("stopRecording") {
      synchronized(lock) {
        running.set(false)
        connection?.disconnect()
        mapOf<String, Any?>("uri" to currentFile?.toURI()?.toString())
      }
    }

    AsyncFunction("getStatus") {
      synchronized(lock) {
        mapOf<String, Any?>(
          "recording" to running.get(),
          "uri" to currentFile?.toURI()?.toString(),
          "title" to currentTitle,
          "startedAt" to startedAt,
        )
      }
    }

    AsyncFunction("listRecordings") {
      val directory = recordingsDirectory()
      directory.listFiles()
        ?.filter { it.isFile && it.extension.equals("mp3", ignoreCase = true) }
        ?.sortedByDescending { it.lastModified() }
        ?.map { file ->
          mapOf<String, Any?>(
            "uri" to file.toURI().toString(),
            "name" to file.nameWithoutExtension,
            "title" to "Запись эфира",
            "station" to currentStation,
            "size" to file.length(),
            "createdAt" to file.lastModified(),
          )
        }
        ?: emptyList<Map<String, Any?>>()
    }

    AsyncFunction("deleteRecording") { uri: String ->
      val file = File(URL(uri).toURI())
      val directory = recordingsDirectory().canonicalFile
      if (file.canonicalFile.parentFile != directory) {
        throw IllegalArgumentException("Недопустимый путь записи")
      }
      file.delete()
      null
    }
  }

  private fun capture(streamUrl: String, file: File) {
    var input: BufferedInputStream? = null
    var output: FileOutputStream? = null
    try {
      val url = URL(streamUrl)
      val http = (url.openConnection() as HttpURLConnection).apply {
        connectTimeout = 15000
        readTimeout = 30000
        setRequestProperty("Icy-MetaData", "1")
        setRequestProperty("User-Agent", "RadioBezNaushnikov/1.0")
      }
      synchronized(lock) { connection = http }
      http.connect()
      val metaInt = http.getHeaderFieldInt("icy-metaint", 0)
      input = BufferedInputStream(http.inputStream, 32 * 1024)
      output = FileOutputStream(file)
      val buffer = ByteArray(16 * 1024)
      var audioLeft = if (metaInt > 0) metaInt else Int.MAX_VALUE
      var wroteAudio = false

      while (running.get()) {
        val wanted = minOf(buffer.size, audioLeft)
        val read = input.read(buffer, 0, wanted)
        if (read < 0) break
        if (read > 0) {
          output.write(buffer, 0, read)
          wroteAudio = true
          audioLeft -= read
        }
        if (audioLeft == 0 && metaInt > 0) {
          val metadataLength = input.read()
          if (metadataLength < 0) break
          val metadata = ByteArray(metadataLength * 16)
          readFully(input, metadata)
          val title = parseTitle(String(metadata, Charsets.ISO_8859_1))
          var shouldStopAfterTitleChange = false
          if (title.isNotEmpty()) {
            synchronized(lock) {
              if (currentTitle.isEmpty()) currentTitle = title
              else if (wroteAudio && title != currentTitle) {
                currentTitle = title
                shouldStopAfterTitleChange = true
              }
            }
          }
          if (shouldStopAfterTitleChange) {
            // Дослушиваем ещё 10 секунд после смены трека, затем завершаем файл.
            // Проверяем running короткими интервалами, чтобы ручная остановка сработала сразу.
            val deadline = System.currentTimeMillis() + EXTRA_RECORDING_AFTER_TITLE_CHANGE_MS
            while (running.get() && System.currentTimeMillis() < deadline) {
              try {
                Thread.sleep(100)
              } catch (_: InterruptedException) {
                Thread.currentThread().interrupt()
                break
              }
            }
            if (running.get()) running.set(false)
          }
          audioLeft = metaInt
        }
      }
      output.flush()
    } catch (_: Exception) {
      // A stopped stream or a station disconnect closes the recording gracefully.
    } finally {
      try { output?.close() } catch (_: Exception) {}
      try { input?.close() } catch (_: Exception) {}
      synchronized(lock) {
        connection?.disconnect()
        connection = null
        running.set(false)
      }
    }
  }

  private fun readFully(input: BufferedInputStream, target: ByteArray) {
    var offset = 0
    while (offset < target.size && running.get()) {
      val read = input.read(target, offset, target.size - offset)
      if (read < 0) break
      offset += read
    }
  }

  private fun parseTitle(metadata: String): String {
    val match = Pattern.compile("StreamTitle='([^']*)'", Pattern.CASE_INSENSITIVE).matcher(metadata)
    return if (match.find()) match.group(1)?.trim().orEmpty() else ""
  }
}
