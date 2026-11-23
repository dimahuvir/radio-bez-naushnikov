import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { setAudioModeAsync, useAudioPlayer, type AudioPlayer } from "expo-audio";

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

const SELECTED_STATION_KEY = "radio-selected-station";

function setPlayerVolume(player: AudioPlayer, value: number) {
  Reflect.set(player, "volume", value);
}

function formatDuration(startedAt: number) {
  if (!startedAt) return "00:00";
  const seconds = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

export default function RecordingsScreen() {
  const [station, setStation] = useState<RadioStation>(RADIO_STATIONS[0]);
  const [recordings, setRecordings] = useState<RadioRecording[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingStartedAt, setRecordingStartedAt] = useState(0);
  const [recordingMessage, setRecordingMessage] = useState("");
  // Записи также воспроизводятся без искусственного ограничения громкости.
  const [volume] = useState(1);
  const player = useAudioPlayer(null, { updateInterval: 500, keepAudioSessionActive: true });

  const refreshRecordings = async () => {
    const recorder = getRadioRecorder();
    if (!recorder) return;
    setRecordings(await recorder.listRecordings());
  };

  useEffect(() => {
    void setAudioModeAsync({
      allowsRecording: false,
      interruptionMode: "doNotMix",
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      shouldRouteThroughEarpiece: false,
    });
    const loadStation = async () => {
      const savedId = await AsyncStorage.getItem(SELECTED_STATION_KEY);
      const saved = RADIO_STATIONS.find((item) => item.id === savedId);
      if (saved) setStation(saved);
    };
    void loadStation();
    const initialRefresh = setTimeout(() => void refreshRecordings(), 0);
    return () => clearTimeout(initialRefresh);
  }, []);

  useEffect(() => {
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
    return () => clearInterval(timer);
  }, [isRecording]);

  const startRecording = async () => {
    const recorder = getRadioRecorder();
    if (!recorder) {
      setRecordingMessage("Запись доступна в автономном Android APK");
      return;
    }
    try {
      const result = await recorder.startRecording(station.streamUrl, station.name);
      const status = await recorder.getStatus();
      setIsRecording(true);
      setRecordingStartedAt(status.startedAt || Date.now());
      setRecordingMessage(`Записывается: ${result.uri.split("/").pop() ?? "запись.mp3"}`);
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
    player.replace(recording.uri);
    setPlayerVolume(player, volume);
    player.play();
    setRecordingMessage(`Воспроизводится: ${recording.name}`);
  };

  const deleteRecording = async (recording: RadioRecording) => {
    const recorder = getRadioRecorder();
    if (!recorder) return;
    await recorder.deleteRecording(recording.uri);
    await refreshRecordings();
  };

  return (
    <ScreenContainer containerClassName="bg-[#081B33]" safeAreaClassName="bg-[#081B33]">
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>РАДИО БЕЗ НАУШНИКОВ</Text>
            <Text style={styles.title}>Мои записи.</Text>
          </View>
          <MaterialIcons name="folder" size={28} color={COLORS.teal} />
        </View>

        <View style={styles.folderCard}>
          <View style={styles.folderIcon}>
            <MaterialIcons name="folder-open" size={27} color={COLORS.teal} />
          </View>
          <View style={styles.folderTextWrap}>
            <Text style={styles.folderLabel}>ПАПКА ЗАПИСЕЙ</Text>
            <Text style={styles.folderName}>radio-recordings</Text>
            <Text style={styles.folderHint}>Все записи эфира сохраняются сюда</Text>
          </View>
          <Text style={styles.folderCount}>{recordings.length}</Text>
        </View>

        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={styles.recordBadge}>
              <MaterialIcons name="radio" size={15} color={COLORS.teal} />
              <Text style={styles.recordBadgeText}>ЗАПИСЬ ЭФИРА</Text>
            </View>
            <Text style={styles.stationLocation}>{station.location}</Text>
          </View>
          <Text style={styles.stationName}>{station.name}</Text>
          <Text style={styles.stationGenre}>{station.genre.toUpperCase()}</Text>
          <Text style={styles.description}>Запись сохраняется прямо из цифрового потока, без микрофона.</Text>
          <Text style={styles.autoStopHint}>Автостоп после смены названия песни, если станция передаёт ICY-метаданные.</Text>

          <View style={styles.recordStatusRow}>
            <View style={[styles.statusDot, { backgroundColor: isRecording ? COLORS.danger : COLORS.muted }]} />
            <Text style={styles.statusText}>{isRecording ? formatDuration(recordingStartedAt) : "Готово к записи"}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isRecording ? "Остановить запись" : "Начать запись эфира"}
            onPress={isRecording ? stopRecording : startRecording}
            style={({ pressed }) => [styles.recordButton, isRecording && styles.recordButtonActive, pressed && styles.pressed]}
          >
            <MaterialIcons name={isRecording ? "stop" : "fiber-manual-record"} size={22} color={COLORS.text} />
            <Text style={styles.recordButtonText}>{isRecording ? "ОСТАНОВИТЬ ЗАПИСЬ" : "НАЧАТЬ ЗАПИСЬ"}</Text>
          </Pressable>
          {!!recordingMessage && <Text style={styles.message}>{recordingMessage}</Text>}
        </View>

        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionLabel}>СОДЕРЖИМОЕ ПАПКИ</Text>
            <Text style={styles.sectionTitle}>Сохранённые записи</Text>
          </View>
          <Text style={styles.count}>{recordings.length}</Text>
        </View>

        {recordings.length === 0 ? (
          <View style={styles.emptyState}>
            <MaterialIcons name="audio-file" size={32} color={COLORS.muted} />
            <Text style={styles.emptyTitle}>Папка пока пуста</Text>
            <Text style={styles.emptyText}>Начни запись эфира, и готовые файлы появятся здесь.</Text>
          </View>
        ) : (
          <View style={styles.recordingsList}>
            {recordings.map((recording) => (
              <View key={recording.uri} style={styles.recordingRow}>
                <Pressable onPress={() => playRecording(recording)} style={styles.recordingInfo}>
                  <View style={styles.fileIcon}><MaterialIcons name="audiotrack" size={20} color={COLORS.teal} /></View>
                  <View style={styles.recordingTextWrap}>
                    <Text numberOfLines={1} style={styles.recordingName}>{recording.name}</Text>
                    <Text style={styles.recordingMeta}>{formatFileSize(recording.size)} · нажми для воспроизведения</Text>
                  </View>
                </Pressable>
                <Pressable onPress={() => void deleteRecording(recording)} hitSlop={8} style={styles.deleteButton}>
                  <MaterialIcons name="delete-outline" size={22} color={COLORS.muted} />
                </Pressable>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 34, gap: 18 },
  header: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" },
  eyebrow: { color: COLORS.teal, fontSize: 11, fontWeight: "800", letterSpacing: 1.8 },
  title: { color: COLORS.text, fontSize: 34, fontWeight: "800", letterSpacing: -1.2, marginTop: 5 },
  folderCard: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: COLORS.panel, borderRadius: 18, borderWidth: 1, borderColor: COLORS.border, padding: 13 },
  folderIcon: { width: 48, height: 48, borderRadius: 15, backgroundColor: COLORS.panelRaised, alignItems: "center", justifyContent: "center" },
  folderTextWrap: { flex: 1 },
  folderLabel: { color: COLORS.muted, fontSize: 9, fontWeight: "800", letterSpacing: 1.3 },
  folderName: { color: COLORS.text, fontSize: 14, fontWeight: "800", marginTop: 3 },
  folderHint: { color: COLORS.muted, fontSize: 10, marginTop: 3 },
  folderCount: { color: COLORS.teal, fontSize: 20, fontWeight: "800", paddingHorizontal: 4 },
  heroCard: { backgroundColor: COLORS.panel, borderRadius: 26, borderWidth: 1, borderColor: COLORS.border, padding: 20, shadowColor: "#000", shadowOpacity: 0.22, shadowRadius: 18, shadowOffset: { width: 0, height: 10 }, elevation: 6 },
  heroTopRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  recordBadge: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 20, backgroundColor: "#174C5A", paddingHorizontal: 10, paddingVertical: 6 },
  recordBadgeText: { color: COLORS.tealSoft, fontSize: 10, fontWeight: "800", letterSpacing: 1 },
  stationLocation: { color: COLORS.muted, fontSize: 11, fontWeight: "700", letterSpacing: 0.8 },
  stationName: { color: COLORS.text, fontSize: 25, fontWeight: "800", marginTop: 24 },
  stationGenre: { color: COLORS.teal, fontSize: 11, fontWeight: "800", letterSpacing: 1.4, marginTop: 4 },
  description: { color: COLORS.muted, fontSize: 14, lineHeight: 21, marginTop: 11 },
  autoStopHint: { color: "#6F95AF", fontSize: 11, lineHeight: 16, marginTop: 8 },
  recordStatusRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 18 },
  statusDot: { width: 9, height: 9, borderRadius: 9 },
  statusText: { color: COLORS.muted, fontSize: 12, fontWeight: "700" },
  recordButton: { minHeight: 56, marginTop: 13, borderRadius: 17, backgroundColor: COLORS.panelRaised, borderWidth: 1, borderColor: COLORS.teal, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  recordButtonActive: { backgroundColor: "#7A2944", borderColor: COLORS.danger },
  recordButtonText: { color: COLORS.text, fontSize: 12, fontWeight: "900", letterSpacing: 0.5 },
  message: { color: COLORS.tealSoft, fontSize: 11, lineHeight: 16, marginTop: 10 },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", marginTop: 2 },
  sectionLabel: { color: COLORS.muted, fontSize: 10, fontWeight: "800", letterSpacing: 1.5 },
  sectionTitle: { color: COLORS.text, fontSize: 21, fontWeight: "800", marginTop: 4 },
  count: { color: COLORS.teal, fontSize: 20, fontWeight: "800" },
  emptyState: { borderRadius: 18, borderWidth: 1, borderColor: COLORS.border, padding: 28, alignItems: "center", gap: 8 },
  emptyTitle: { color: COLORS.text, fontSize: 15, fontWeight: "800" },
  emptyText: { color: COLORS.muted, fontSize: 13, lineHeight: 19, textAlign: "center" },
  recordingsList: { borderRadius: 18, backgroundColor: COLORS.panel, borderWidth: 1, borderColor: COLORS.border, overflow: "hidden" },
  recordingRow: { minHeight: 72, borderBottomWidth: 1, borderBottomColor: COLORS.border, flexDirection: "row", alignItems: "center", paddingHorizontal: 12 },
  recordingInfo: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
  fileIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: COLORS.panelRaised, alignItems: "center", justifyContent: "center" },
  recordingTextWrap: { flex: 1 },
  recordingName: { color: COLORS.text, fontSize: 12, fontWeight: "700" },
  recordingMeta: { color: COLORS.muted, fontSize: 10, marginTop: 3 },
  deleteButton: { padding: 8 },
  pressed: { opacity: 0.76 },
});
