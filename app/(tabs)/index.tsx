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
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  type AudioPlayer,
} from "expo-audio";

import { RADIO_STATIONS, type RadioStation } from "@/constants/stations";
import { ScreenContainer } from "@/components/screen-container";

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

const VOLUME_LEVELS = [0.2, 0.4, 0.6, 0.8, 1, 1.2];
const SELECTED_STATION_KEY = "radio-selected-station";

function setPlayerVolume(player: AudioPlayer, value: number) {
  Reflect.set(player, "volume", value);
}

type Filter = "all" | "favorites";

export default function HomeScreen() {
  const [selectedStation, setSelectedStation] = useState<RadioStation>(RADIO_STATIONS[0]);
  const [favorites, setFavorites] = useState<string[]>(["us-only-rap-radio"]);
  const [filter, setFilter] = useState<Filter>("all");
  // 1.2 — усиленный программный уровень, если его поддерживает аудиодрайвер.
  const [volume, setVolume] = useState(1.2);
  const [hasStarted, setHasStarted] = useState(false);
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
    void AsyncStorage.setItem(SELECTED_STATION_KEY, station.id);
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

  const toggleMute = () => {
    setVolume((current) => (current === 0 ? 1.2 : 0));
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
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={volume === 0 ? "Включить звук" : "Отключить звук"}
            onPress={toggleMute}
            style={({ pressed }) => [styles.liveDotWrap, pressed && styles.pressed]}
          >
            <MaterialIcons name={volume === 0 ? "volume-off" : "volume-up"} size={24} color={volume === 0 ? COLORS.danger : COLORS.teal} />
            <View style={[styles.liveDot, { backgroundColor: statusColor }]} />
            <Text style={styles.liveText}>{statusLabel.toUpperCase()}</Text>
          </Pressable>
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
                  <Text style={styles.stationFlag} accessibilityLabel={`Страна: ${station.countryFlag}`}>
                    {station.countryFlag}
                  </Text>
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
  stationFlag: {
    fontSize: 21,
    marginHorizontal: 2,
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
