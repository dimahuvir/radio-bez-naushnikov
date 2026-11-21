import { useEffect, useMemo, useState } from "react";
import {
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  type AudioPlayer,
} from "expo-audio";

import { RADIO_STATIONS, type RadioStation } from "@/constants/stations";
import { ScreenContainer } from "@/components/screen-container";
import { getRadioRecorder, type RadioRecording } from "@/modules/radio-recorder";

const COLORS = {
  background: "#081B33",
  panel: "#0F2B4A",
  panelRaised: "#12365A",
  teal: "#27D3C2",
  tealSoft: "#8EF4E9",
  text: "#F4FBFF",
  muted: "#A5C0D4",
  border: "#1F4A6B",
  danger: "#FF7E9D",
};

const VOLUME_LEVELS = [0.2, 0.4, 0.6, 0.8, 1];

function setPlayerVolume(player: AudioPlayer, value: number) {
  Reflect.set(player, "volume", value);
}

type Filter = "all" | "favorites";

function formatDuration(startedAt: number) {
  if (!startedAt) return "00:00";
  const seconds = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

export default function HomeScreen() {
  const [selectedStation, setSelectedStation] = useState<RadioStation>(RADIO_STATIONS[0]);
  const [favorites, setFavorites] = useState<string[]>(["us-only-rap-radio"]);
  const [filter, setFilter] = useState<Filter>("all");
  const [volume, setVolume] = useState(0.8);
  const [hasStarted, setHasStarted] = useState(false);
  const [recordings, setRecordings] = useState<RadioRecording[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingStartedAt, setRecordingStartedAt] = useState(0);
  const [recordingMessage, setRecordingMessage] = useState("");
  const [waveAnimations] = useState(() =>
    Array.from({ length: 12 }, () => new Animated.Value(0.45)),
  );

  const player = useAudioPlayer(null, {
    updateInterval: 500,
    preferredForwardBufferDuration: 6,
    keepAudioSessionActive: true,
  });
  const status = useAudioPlayerStatus(player);

  useEffect(() => {
    void setAudioModeAsync({
      allowsRecording: false,
      interruptionMode: "doNotMix",
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      shouldRouteThroughEarpiece: false,
    });
  }, []);

  useEffect(() => {
    setPlayerVolume(player, volume);
  }, [player, volume]);

  useEffect(() => {
    player.setActiveForLockScreen(true, {
      title: selectedStation.name,
      artist: selectedStation.genre,
      albumTitle: "Радио без наушников",
    });
    return () => player.setActiveForLockScreen(false);
  }, [player, selectedStation]);

  const visibleStations = useMemo(
    () =>
      RADIO_STATIONS.filter((station) =>
        filter === "favorites" ? favorites.includes(station.id) : true,
      ),
    [favorites, filter],
  );

  const isPlaying = status.playing;
  const isBuffering = status.isBuffering || (hasStarted && !status.isLoaded && !status.error);
  const hasError = Boolean(status.error);

  const refreshRecordings = async () => {
    const recorder = getRadioRecorder();
    if (!recorder) return;
    setRecordings(await recorder.listRecordings());
  };

  useEffect(() => {
    const initialRefresh = setTimeout(() => void refreshRecordings(), 0);
    const timer = setInterval(async () => {
      const recorder = getRadioRecorder();
      if (!recorder) return;
      const next = await recorder.getStatus();
      setIsRecording(next.recording);
      setRecordingStartedAt(next.startedAt);
      if (!next.recording && isRecording) {
        setRecordingStartedAt(0);
        setRecordingMessage("Запись сохранена после окончания песни");
        void refreshRecordings();
      }
    }, 1000);
    return () => {
      clearTimeout(initialRefresh);
      clearInterval(timer);
    };
  }, [isRecording]);

  const startRecording = async () => {
    const recorder = getRadioRecorder();
    if (!recorder) {
      setRecordingMessage("Запись доступна в автономном Android APK");
      return;
    }
    try {
      const result = await recorder.startRecording(selectedStation.streamUrl, selectedStation.name);
      const status = await recorder.getStatus();
      setIsRecording(true);
      setRecordingStartedAt(status.startedAt || Date.now());
      setRecordingMessage(`Файл создаётся: ${result.uri.split("/").pop() ?? "запись.mp3"}`);
    } catch (error) {
      setRecordingMessage(error instanceof Error ? error.message : "Не удалось начать запись");
    }
  };

  const stopRecording = async () => {
    const recorder = getRadioRecorder();
    if (!recorder) return;
    await recorder.stopRecording();
    setIsRecording(false);
    setRecordingStartedAt(0);
    setRecordingMessage("Запись остановлена и сохранена");
    setTimeout(() => void refreshRecordings(), 250);
  };

  const playRecording = (recording: RadioRecording) => {
    setSelectedStation({
      ...selectedStation,
      name: recording.name,
      streamUrl: recording.uri,
      description: "Локальная запись эфира",
    });
    player.replace(recording.uri);
    setPlayerVolume(player, volume);
    player.play();
    setHasStarted(true);
  };

  const deleteRecording = async (recording: RadioRecording) => {
    const recorder = getRadioRecorder();
    if (!recorder) return;
    await recorder.deleteRecording(recording.uri);
    await refreshRecordings();
  };

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;

    if (isPlaying) {
      const animateWave = () => {
        waveAnimations.forEach((value, index) => {
          Animated.timing(value, {
            toValue: 0.35 + Math.random() * (index % 3 === 0 ? 1.3 : 0.9),
            duration: 150 + Math.round(Math.random() * 180),
            useNativeDriver: true,
          }).start();
        });
      };

      animateWave();
      interval = setInterval(animateWave, 210);
    } else {
      waveAnimations.forEach((value) => {
        Animated.timing(value, {
          toValue: 0.5,
          duration: 220,
          useNativeDriver: true,
        }).start();
      });
    }

    return () => {
      if (interval) clearInterval(interval);
      waveAnimations.forEach((value) => value.stopAnimation());
    };
  }, [isPlaying, waveAnimations]);

  const toggleFavorite = (stationId: string) => {
    setFavorites((current) =>
      current.includes(stationId)
        ? current.filter((id) => id !== stationId)
        : [...current, stationId],
    );
  };

  const selectStation = (station: RadioStation) => {
    setSelectedStation(station);
    setHasStarted(true);
    player.replace(station.streamUrl);
    setPlayerVolume(player, volume);
    player.play();
  };

  const startPlayback = () => {
    setHasStarted(true);
    if (!isPlaying) {
      player.replace(selectedStation.streamUrl);
      setPlayerVolume(player, volume);
      player.play();
    }
  };

  const stopPlayback = () => {
    setHasStarted(false);
    player.pause();
  };

  const statusLabel = hasError
    ? "Ошибка соединения"
    : isBuffering
      ? "Подключение"
      : isPlaying
        ? "В эфире"
        : hasStarted
          ? "Остановлено"
          : "Готов к эфиру";

  const statusColor = hasError ? COLORS.danger : isPlaying ? COLORS.teal : COLORS.muted;

  return (
    <ScreenContainer containerClassName="bg-[#081B33]" safeAreaClassName="bg-[#081B33]">
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>РАДИО БЕЗ НАУШНИКОВ</Text>
            <Text style={styles.title}>Твой эфир.</Text>
          </View>
          <View style={styles.liveDotWrap}>
            <View style={[styles.liveDot, { backgroundColor: statusColor }]} />
            <Text style={styles.liveText}>{statusLabel.toUpperCase()}</Text>
          </View>
        </View>

        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={styles.onSpeakerBadge}>
              <MaterialIcons name="volume-up" size={14} color={COLORS.teal} />
              <Text style={styles.onSpeakerText}>ON SPEAKER</Text>
            </View>
            <Text style={styles.location}>{selectedStation.location}</Text>
          </View>

          <View style={styles.waveRow} accessibilityLabel="Визуализация радиосигнала">
            {[10, 18, 28, 15, 36, 20, 42, 24, 33, 16, 29, 12].map((height, index) => (
              <Animated.View
                key={`${height}-${index}`}
                style={[
                  styles.waveBar,
                  {
                    height,
                    backgroundColor: isPlaying ? COLORS.teal : COLORS.border,
                    opacity: isPlaying ? 0.75 + (index % 3) * 0.08 : 1,
                    transform: [{ scaleY: waveAnimations[index] }],
                  },
                ]}
              />
            ))}
          </View>

          <Text style={styles.stationName}>{selectedStation.name}</Text>
          <Text style={styles.stationGenre}>{selectedStation.genre.toUpperCase()}</Text>
          <Text style={styles.description}>{selectedStation.description}</Text>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isPlaying ? "Остановить эфир" : "Запустить эфир"}
            onPress={isPlaying ? stopPlayback : startPlayback}
            style={({ pressed }) => [styles.playButton, pressed && styles.pressed]}
          >
            <MaterialIcons
              name={isPlaying ? "pause" : "play-arrow"}
              size={34}
              color={COLORS.background}
            />
            <Text style={styles.playButtonText}>{isPlaying ? "ОСТАНОВИТЬ" : "ВКЛЮЧИТЬ ЭФИР"}</Text>
          </Pressable>

          {hasError && (
            <Text style={styles.errorText}>
              Поток временно недоступен. Проверь интернет и попробуй ещё раз.
            </Text>
          )}
        </View>

        <View style={styles.controlsPanel}>
          <View style={styles.controlHeader}>
            <View>
              <Text style={styles.sectionLabel}>ГРОМКОСТЬ</Text>
              <Text style={styles.volumeValue}>{Math.round(volume * 100)}%</Text>
            </View>
            <MaterialIcons name={volume === 0 ? "volume-off" : "volume-up"} size={24} color={COLORS.teal} />
          </View>
          <View style={styles.volumeRow}>
            {VOLUME_LEVELS.map((level) => (
              <Pressable
                key={level}
                accessibilityRole="button"
                accessibilityLabel={`Громкость ${Math.round(level * 100)} процентов`}
                onPress={() => setVolume(level)}
                style={({ pressed }) => [styles.volumeSegment, pressed && styles.pressed]}
              >
                <View
                  style={[
                    styles.volumeBar,
                    { backgroundColor: volume >= level ? COLORS.teal : COLORS.border },
                  ]}
                />
              </Pressable>
            ))}
          </View>
          <Text style={styles.speakerHint}>Звук направлен на основной динамик телефона.</Text>
        </View>

        <View style={styles.recordingPanel}>
          <View style={styles.controlHeader}>
            <View>
              <Text style={styles.sectionLabel}>ЗАПИСЬ ЭФИРА</Text>
              <Text style={styles.recordingTitle}>{isRecording ? formatDuration(recordingStartedAt) : "Сохрани песню"}</Text>
            </View>
            <MaterialIcons name={isRecording ? "fiber-manual-record" : "radio"} size={24} color={isRecording ? COLORS.danger : COLORS.teal} />
          </View>
          <Text style={styles.recordingHint}>
            {isRecording ? "Остановится автоматически при смене названия песни" : "Запись сохраняется без микрофона, прямо из потока"}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isRecording ? "Остановить запись" : "Начать запись эфира"}
            onPress={isRecording ? stopRecording : startRecording}
            style={({ pressed }) => [styles.recordButton, isRecording && styles.recordButtonActive, pressed && styles.pressed]}
          >
            <MaterialIcons name={isRecording ? "stop" : "fiber-manual-record"} size={21} color={COLORS.text} />
            <Text style={styles.recordButtonText}>{isRecording ? "ОСТАНОВИТЬ ЗАПИСЬ" : "НАЧАТЬ ЗАПИСЬ"}</Text>
          </Pressable>
          {!!recordingMessage && <Text style={styles.recordingMessage}>{recordingMessage}</Text>}
          {recordings.length > 0 && (
            <View style={styles.recordingsList}>
              {recordings.slice(0, 5).map((recording) => (
                <View key={recording.uri} style={styles.recordingRow}>
                  <Pressable onPress={() => playRecording(recording)} style={styles.recordingInfo}>
                    <MaterialIcons name="audiotrack" size={20} color={COLORS.teal} />
                    <View style={styles.recordingTextWrap}>
                      <Text numberOfLines={1} style={styles.recordingName}>{recording.name}</Text>
                      <Text style={styles.recordingMeta}>{formatFileSize(recording.size)}</Text>
                    </View>
                  </Pressable>
                  <Pressable onPress={() => void deleteRecording(recording)} hitSlop={8} style={styles.deleteButton}>
                    <MaterialIcons name="delete-outline" size={21} color={COLORS.muted} />
                  </Pressable>
                </View>
              ))}
            </View>
          )}
        </View>

        <View style={styles.catalogHeader}>
          <View>
            <Text style={styles.sectionLabel}>КАТАЛОГ</Text>
            <Text style={styles.catalogTitle}>Выбери волну</Text>
          </View>
          <View style={styles.filterRow}>
            {(["all", "favorites"] as Filter[]).map((item) => (
              <Pressable
                key={item}
                onPress={() => setFilter(item)}
                style={[styles.filterButton, filter === item && styles.filterButtonActive]}
              >
                <Text style={[styles.filterText, filter === item && styles.filterTextActive]}>
                  {item === "all" ? "Все" : "Избранное"}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={styles.stationList}>
          {visibleStations.length === 0 ? (
            <View style={styles.emptyState}>
              <MaterialIcons name="star-border" size={24} color={COLORS.muted} />
              <Text style={styles.emptyText}>Добавь станции в избранное, чтобы увидеть их здесь.</Text>
            </View>
          ) : (
            visibleStations.map((station) => {
              const isSelected = station.id === selectedStation.id;
              const isFavorite = favorites.includes(station.id);
              return (
                <Pressable
                  key={station.id}
                  onPress={() => selectStation(station)}
                  style={({ pressed }) => [
                    styles.stationRow,
                    isSelected && styles.stationRowSelected,
                    pressed && styles.pressed,
                  ]}
                >
                  <View style={[styles.stationAvatar, { borderColor: station.accent }]}>
                    <Text style={[styles.stationAvatarText, { color: station.accent }]}>{station.shortName}</Text>
                  </View>
                  <View style={styles.stationInfo}>
                    <Text style={styles.stationRowName}>{station.name}</Text>
                    <Text style={styles.stationRowMeta}>{station.genre}  ·  {station.location}</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={isFavorite ? `Удалить ${station.name} из избранного` : `Добавить ${station.name} в избранное`}
                    hitSlop={10}
                    onPress={() => toggleFavorite(station.id)}
                    style={styles.favoriteButton}
                  >
                    <MaterialIcons
                      name={isFavorite ? "star" : "star-border"}
                      size={24}
                      color={isFavorite ? COLORS.teal : COLORS.muted}
                    />
                  </Pressable>
                  {isSelected && <View style={styles.selectedMark} />}
                </Pressable>
              );
            })
          )}
        </View>

        <Text style={styles.footerNote}>Интернет-радио · нужен мобильный интернет или Wi‑Fi</Text>
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 34,
    gap: 18,
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
  },
  eyebrow: {
    color: COLORS.teal,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.8,
  },
  title: {
    color: COLORS.text,
    fontSize: 34,
    fontWeight: "800",
    letterSpacing: -1.2,
    marginTop: 5,
  },
  liveDotWrap: {
    alignItems: "flex-end",
    gap: 5,
    paddingTop: 4,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 8,
  },
  liveText: {
    color: COLORS.muted,
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 1.1,
  },
  heroCard: {
    backgroundColor: COLORS.panel,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 20,
    shadowColor: "#000",
    shadowOpacity: 0.22,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 6,
  },
  heroTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  onSpeakerBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 20,
    backgroundColor: "#174C5A",
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  onSpeakerText: {
    color: COLORS.tealSoft,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
  },
  location: {
    color: COLORS.muted,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.8,
  },
  waveRow: {
    height: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 22,
    marginBottom: 18,
  },
  waveBar: {
    width: 4,
    borderRadius: 4,
  },
  stationName: {
    color: COLORS.text,
    fontSize: 26,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  stationGenre: {
    color: COLORS.teal,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.4,
    marginTop: 4,
  },
  description: {
    color: COLORS.muted,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 11,
    maxWidth: 320,
  },
  playButton: {
    minHeight: 58,
    marginTop: 20,
    borderRadius: 18,
    backgroundColor: COLORS.teal,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
  },
  playButtonText: {
    color: COLORS.background,
    fontSize: 14,
    fontWeight: "900",
    letterSpacing: 0.7,
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 12,
    textAlign: "center",
  },
  controlsPanel: {
    borderRadius: 20,
    backgroundColor: "#0A2340",
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 16,
    paddingVertical: 15,
  },
  controlHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sectionLabel: {
    color: COLORS.muted,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.5,
  },
  volumeValue: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "800",
    marginTop: 3,
  },
  volumeRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 7,
    height: 34,
    marginTop: 4,
  },
  volumeSegment: {
    flex: 1,
    height: 34,
    justifyContent: "flex-end",
  },
  volumeBar: {
    height: 10,
    borderRadius: 4,
  },
  speakerHint: {
    color: COLORS.muted,
    fontSize: 11,
    marginTop: 10,
  },
  recordingPanel: {
    borderRadius: 20,
    backgroundColor: "#0A2340",
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 16,
    paddingVertical: 15,
  },
  recordingTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "800",
    marginTop: 3,
  },
  recordingHint: {
    color: COLORS.muted,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 8,
  },
  recordButton: {
    minHeight: 48,
    marginTop: 12,
    borderRadius: 14,
    backgroundColor: COLORS.panelRaised,
    borderWidth: 1,
    borderColor: COLORS.teal,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  recordButtonActive: {
    backgroundColor: "#7A2944",
    borderColor: COLORS.danger,
  },
  recordButtonText: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  recordingMessage: {
    color: COLORS.tealSoft,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 9,
  },
  recordingsList: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    marginTop: 13,
  },
  recordingRow: {
    minHeight: 52,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    flexDirection: "row",
    alignItems: "center",
  },
  recordingInfo: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingVertical: 8,
  },
  recordingTextWrap: {
    flex: 1,
  },
  recordingName: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "700",
  },
  recordingMeta: {
    color: COLORS.muted,
    fontSize: 10,
    marginTop: 2,
  },
  deleteButton: {
    padding: 8,
  },
  catalogHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    gap: 12,
    marginTop: 2,
  },
  catalogTitle: {
    color: COLORS.text,
    fontSize: 21,
    fontWeight: "800",
    marginTop: 4,
  },
  filterRow: {
    flexDirection: "row",
    gap: 6,
  },
  filterButton: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  filterButtonActive: {
    backgroundColor: COLORS.panelRaised,
    borderColor: COLORS.teal,
  },
  filterText: {
    color: COLORS.muted,
    fontSize: 11,
    fontWeight: "700",
  },
  filterTextActive: {
    color: COLORS.tealSoft,
  },
  stationList: {
    gap: 9,
  },
  stationRow: {
    minHeight: 72,
    borderRadius: 18,
    backgroundColor: COLORS.panel,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    gap: 12,
    position: "relative",
  },
  stationRowSelected: {
    backgroundColor: COLORS.panelRaised,
    borderColor: COLORS.teal,
  },
  stationAvatar: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  stationAvatarText: {
    fontSize: 12,
    fontWeight: "900",
  },
  stationInfo: {
    flex: 1,
  },
  stationRowName: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: "800",
  },
  stationRowMeta: {
    color: COLORS.muted,
    fontSize: 11,
    marginTop: 4,
  },
  favoriteButton: {
    padding: 6,
  },
  selectedMark: {
    position: "absolute",
    left: 0,
    top: 16,
    bottom: 16,
    width: 3,
    borderRadius: 3,
    backgroundColor: COLORS.teal,
  },
  emptyState: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 24,
    alignItems: "center",
    gap: 9,
  },
  emptyText: {
    color: COLORS.muted,
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
  },
  footerNote: {
    color: "#6F95AF",
    fontSize: 11,
    textAlign: "center",
    marginTop: 3,
  },
  pressed: {
    opacity: 0.76,
  },
});
