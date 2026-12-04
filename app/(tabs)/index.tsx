import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Easing,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  ImageBackground,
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
import { getRadioRecorder } from "@/modules/radio-recorder";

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
const CUSTOM_STATIONS_KEY = "radio-custom-stations";
const HIDDEN_STATIONS_KEY = "radio-hidden-stations";
const RADIO_BROWSER_API = "https://all.api.radio-browser.info";
const RAP_REFERENCE_STATION_ID = "us-only-rap-radio";
const SLEEP_TIMER_OPTIONS = [0, 15, 30, 60, 90] as const;

function setPlayerVolume(player: AudioPlayer, value: number) {
  Reflect.set(player, "volume", value);
}

function getStationVolume(station: RadioStation, masterVolume: number) {
  if (masterVolume === 0 || station.id === RAP_REFERENCE_STATION_ID) return masterVolume;
  return Math.min(1.5, masterVolume * 1.25);
}

type Filter = "all" | "favorites";

async function checkStreamAvailability(streamUrl: string) {
  const attempts: HeadersInit[] = [{ Range: "bytes=0-1" }, {}];
  for (const headers of attempts) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);
    try {
      const response = await fetch(streamUrl, { method: "GET", headers, signal: controller.signal });
      if (response.ok || response.status === 206) return true;
    } catch {
      // retry without Range
    } finally {
      clearTimeout(timeout);
      controller.abort();
    }
  }
  return false;
}

type DirectoryCountry = { name: string; countrycode: string; stationcount: number };
type DirectoryStation = {
  stationuuid: string;
  name: string;
  country: string;
  countrycode: string;
  url: string;
  url_resolved: string;
  tags: string;
  codec: string;
  bitrate: number;
  favicon: string;
  listeners: number;
};

function countryCodeToFlag(code?: string | null) {
  const normalized = String(code ?? "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(normalized)) return "🌐";
  return [...normalized].map((l) => String.fromCodePoint(l.charCodeAt(0) + 127397)).join("");
}

function formatListenerCount(value?: number | null) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return "—";
  return new Intl.NumberFormat("ru-RU").format(Math.round(value));
}

function formatClock(totalSeconds: number) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

export default function HomeScreen() {
  const [selectedStation, setSelectedStation] = useState<RadioStation>(RADIO_STATIONS[0]);
  const [favorites, setFavorites] = useState<string[]>(["us-only-rap-radio"]);
  const [filter, setFilter] = useState<Filter>("all");
  const [countryFilter, setCountryFilter] = useState("Все страны");
  const [volume, setVolume] = useState(1.2);
  const [customStations, setCustomStations] = useState<RadioStation[]>([]);
  const [hiddenStationIds, setHiddenStationIds] = useState<string[]>([]);
  const [isAddFormOpen, setIsAddFormOpen] = useState(false);
  const [newStationName, setNewStationName] = useState("");
  const [newStationCountry, setNewStationCountry] = useState("");
  const [newStationFlag, setNewStationFlag] = useState("");
  const [newStationUrl, setNewStationUrl] = useState("");
  const [stationFormMessage, setStationFormMessage] = useState("");
  const [isCheckingStation, setIsCheckingStation] = useState(false);
  const [isDirectoryOpen, setIsDirectoryOpen] = useState(false);
  const [directoryCountries, setDirectoryCountries] = useState<DirectoryCountry[]>([]);
  const [directoryCountry, setDirectoryCountry] = useState<DirectoryCountry | null>(null);
  const [directoryStations, setDirectoryStations] = useState<DirectoryStation[]>([]);
  const [isDirectoryLoading, setIsDirectoryLoading] = useState(false);
  const [directoryMessage, setDirectoryMessage] = useState("");
  const [checkingDirectoryStation, setCheckingDirectoryStation] = useState<string | null>(null);
  const [directoryCountryQuery, setDirectoryCountryQuery] = useState("");
  const [directoryStationQuery, setDirectoryStationQuery] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [recordingMessage, setRecordingMessage] = useState("");
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [liveListenerCount, setLiveListenerCount] = useState<number | null>(null);
  const [catalogPage, setCatalogPage] = useState(0);
  const [controlPage, setControlPage] = useState(0); // 0 = громкость, 1 = поиск
  const [stationQuery, setStationQuery] = useState("");
  const [sleepMinutes, setSleepMinutes] = useState<number>(0);
  const [sleepRemaining, setSleepRemaining] = useState(0);

  const pulseAnim = useRef(new Animated.Value(1)).current;
  const waveAnimations = useMemo(
    () => Array.from({ length: 28 }, () => new Animated.Value(0.45)),
    [],
  );
  const secondaryWave = useMemo(
    () => Array.from({ length: 14 }, () => new Animated.Value(0.5)),
    [],
  );

  const startupPlayer = useAudioPlayer(require("../../assets/audio/app-open.wav"));
  const player = useAudioPlayer(null, {
    updateInterval: 500,
    preferredForwardBufferDuration: 6,
    keepAudioSessionActive: true,
  });
  const status = useAudioPlayerStatus(player);

  useEffect(() => {
    let active = true;
    void setAudioModeAsync({
      allowsRecording: false,
      interruptionMode: "doNotMix",
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      shouldRouteThroughEarpiece: false,
    })
      .then(() => {
        if (!active) return;
        Reflect.set(startupPlayer, "volume", 0.7);
        startupPlayer.play();
      })
      .catch(() => undefined);
    return () => {
      active = false;
      startupPlayer.pause();
    };
  }, [startupPlayer]);

  useEffect(() => {
    const loadCustomStations = async () => {
      const saved = await AsyncStorage.getItem(CUSTOM_STATIONS_KEY);
      const savedHidden = await AsyncStorage.getItem(HIDDEN_STATIONS_KEY);
      if (savedHidden) {
        try {
          const hidden = JSON.parse(savedHidden);
          if (Array.isArray(hidden))
            setHiddenStationIds(hidden.filter((id): id is string => typeof id === "string"));
        } catch {
          // ignore
        }
      }
      if (!saved) return;
      try {
        const raw = JSON.parse(saved) as Partial<RadioStation>[];
        const parsed = Array.isArray(raw)
          ? raw
              .filter(
                (s) =>
                  s &&
                  typeof s.id === "string" &&
                  typeof s.name === "string" &&
                  typeof s.streamUrl === "string",
              )
              .map(
                (s) =>
                  ({
                    ...s,
                    country: s.country || s.location || "Мир",
                    countryFlag: s.countryFlag || "🌐",
                  }) as RadioStation,
              )
          : [];
        setCustomStations(parsed);
        const selectedId = await AsyncStorage.getItem(SELECTED_STATION_KEY);
        const savedStation = parsed.find((s) => s.id === selectedId);
        if (savedStation) setSelectedStation(savedStation);
      } catch {
        setStationFormMessage("Не удалось загрузить пользовательские станции");
      }
    };
    void loadCustomStations();
  }, []);

  useEffect(() => {
    setPlayerVolume(player, getStationVolume(selectedStation, volume));
  }, [player, selectedStation, volume]);

  useEffect(() => {
    player.setActiveForLockScreen(true, {
      title: selectedStation.name,
      artist: selectedStation.genre,
      albumTitle: "Радио без наушников",
    });
    return () => player.setActiveForLockScreen(false);
  }, [player, selectedStation]);

  const visibleStations = useMemo(() => {
    const q = stationQuery.trim().toLowerCase();
    return [...RADIO_STATIONS, ...customStations]
      .filter((s) => !hiddenStationIds.includes(s.id))
      .filter((s) =>
        filter === "favorites" ? favorites.includes(s.id) : true,
      )
      .filter(
        (s) => countryFilter === "Все страны" || s.country === countryFilter,
      )
      .filter((s) =>
        q.length === 0
          ? true
          : s.name.toLowerCase().includes(q) ||
            s.genre.toLowerCase().includes(q) ||
            (s.location ?? "").toLowerCase().includes(q),
      );
  }, [countryFilter, customStations, favorites, filter, hiddenStationIds, stationQuery]);

  const countryOptions = useMemo(() => {
    const countries = [...RADIO_STATIONS, ...customStations]
      .filter((s) => !hiddenStationIds.includes(s.id))
      .map((s) => s.country)
      .filter((c): c is string => typeof c === "string" && c.trim().length > 0);
    return ["Все страны", ...Array.from(new Set(countries))];
  }, [customStations, hiddenStationIds]);

  const isPlaying = status.playing;
  const hasError = Boolean(status.error);
  const isBuffering = !isPlaying && !hasError && Boolean(status.isBuffering);

  // ===== Свайп по каталогу (3 страницы) =====
  const changeCatalogPage = useCallback(
    (nextPage: number) => {
      const page = Math.max(0, Math.min(2, nextPage));
      setCatalogPage(page);
      setIsDirectoryOpen(page === 1);
      setFilter(page === 2 ? "favorites" : "all");
      if (page === 1 && directoryCountries.length === 0) void loadDirectoryCountries();
    },
    [directoryCountries.length],
  );

  const catalogPanHandlers = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          Math.abs(g.dx) > Math.abs(g.dy) && Math.abs(g.dx) > 12,
        onPanResponderRelease: (_, g) => {
          if (g.dx < -45) changeCatalogPage(catalogPage + 1);
          if (g.dx > 45) changeCatalogPage(catalogPage - 1);
        },
      }).panHandlers,
    [catalogPage, changeCatalogPage],
  );

  // ===== Свайп по панели громкость ↔ поиск =====
  const controlPanHandlers = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          Math.abs(g.dx) > Math.abs(g.dy) && Math.abs(g.dx) > 14,
        onPanResponderRelease: (_, g) => {
          if (g.dx < -40) setControlPage(1);
          if (g.dx > 40) setControlPage(0);
        },
      }).panHandlers,
    [],
  );

  const visibleDirectoryCountries = directoryCountries.filter((c) =>
    c.name.toLowerCase().includes(directoryCountryQuery.trim().toLowerCase()),
  );
  const visibleDirectoryStations = directoryStations.filter((s) =>
    s.name.toLowerCase().includes(directoryStationQuery.trim().toLowerCase()),
  );

  useEffect(() => {
    const timer = setInterval(async () => {
      const recorder = getRadioRecorder();
      if (!recorder) return;
      const next = await recorder.getStatus();
      setIsRecording(next.recording);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Таймер записи
  useEffect(() => {
    if (!isRecording) return;
    const timer = setInterval(() => setRecordingSeconds((v) => v + 1), 1000);
    return () => clearInterval(timer);
  }, [isRecording]);

  // Пульсация FAB при записи
  useEffect(() => {
    if (!isRecording) {
      pulseAnim.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.18,
          duration: 650,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 650,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [isRecording, pulseAnim]);

  // Онлайн-слушатели
  useEffect(() => {
    const refreshListeners = async () => {
      try {
        const somaChannelId = selectedStation.streamUrl.toLowerCase().includes("groovesalad")
          ? "groovesalad"
          : selectedStation.streamUrl.toLowerCase().includes("defcon")
          ? "defcon"
          : null;
        if (somaChannelId) {
          const r = await fetch("https://api.somafm.com/channels.json");
          if (!r.ok) throw new Error("soma listeners");
          const j = (await r.json()) as { channels?: { id?: string; listeners?: string | number }[] };
          const ch = j.channels?.find((c) => c.id === somaChannelId);
          const v = Number(ch?.listeners);
          if (Number.isFinite(v) && v >= 0) {
            setLiveListenerCount(Math.round(v));
            return;
          }
        }
        const endpoint = selectedStation.directoryUuid
          ? `${RADIO_BROWSER_API}/json/stations/byuuid/${selectedStation.directoryUuid}`
          : `${RADIO_BROWSER_API}/json/stations/search?${new URLSearchParams({
              name: selectedStation.name,
              hidebroken: "false",
              limit: "10",
              order: "votes",
              reverse: "true",
            }).toString()}`;
        const res = await fetch(endpoint);
        if (!res.ok) return;
        const payload = (await res.json()) as { name?: string; url_resolved?: string; listeners?: number }[];
        const n = selectedStation.name.trim().toLowerCase();
        const match = selectedStation.directoryUuid
          ? payload[0]
          : payload.find((i) => i.url_resolved === selectedStation.streamUrl) ??
            payload.find((i) => i.name?.trim().toLowerCase() === n) ??
            payload[0];
        const listeners = Number(match?.listeners);
        if (!Number.isFinite(listeners) || listeners < 0) {
          setLiveListenerCount(null);
          return;
        }
        setLiveListenerCount(Math.round(listeners));
      } catch {
        setLiveListenerCount(null);
      }
    };
    void refreshListeners();
    const timer = setInterval(() => void refreshListeners(), 30000);
    return () => clearInterval(timer);
  }, [
    selectedStation.directoryUuid,
    selectedStation.id,
    selectedStation.name,
    selectedStation.streamUrl,
  ]);

  // Визуализация
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;
    if (isPlaying) {
      const animate = () => {
        waveAnimations.forEach((v, i) => {
          const d = Math.abs(i - (waveAnimations.length - 1) / 2);
          Animated.timing(v, {
            toValue: 0.28 + Math.random() * (1.35 - Math.min(d, 10) * 0.05),
            duration: 140 + Math.round(Math.random() * 180),
            useNativeDriver: true,
          }).start();
        });
        secondaryWave.forEach((v, i) => {
          Animated.timing(v, {
            toValue: 0.3 + Math.random() * (1.0 - (i % 3) * 0.1),
            duration: 180 + Math.round(Math.random() * 200),
            useNativeDriver: true,
          }).start();
        });
      };
      animate();
      interval = setInterval(animate, 180);
    } else {
      [...waveAnimations, ...secondaryWave].forEach((v) => {
        Animated.timing(v, { toValue: 0.5, duration: 220, useNativeDriver: true }).start();
      });
    }
    return () => {
      if (interval) clearInterval(interval);
      [...waveAnimations, ...secondaryWave].forEach((v) => v.stopAnimation());
    };
  }, [isPlaying, waveAnimations, secondaryWave]);

  // Таймер сна
  useEffect(() => {
    if (sleepMinutes === 0) return;
    const timer = setInterval(() => {
      setSleepRemaining((prev) => {
        if (prev <= 1) {
          player.pause();
          setSleepMinutes(0);
          setSleepRemaining(0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [sleepMinutes, player]);

  const toggleFavorite = (stationId: string) => {
    setFavorites((current) =>
      current.includes(stationId)
        ? current.filter((id) => id !== stationId)
        : [...current, stationId],
    );
  };

  const deleteStation = async (station: RadioStation) => {
    const nextStations = customStations.filter((i) => i.id !== station.id);
    const nextHiddenIds = hiddenStationIds.includes(station.id)
      ? hiddenStationIds
      : [...hiddenStationIds, station.id];
    await AsyncStorage.setItem(CUSTOM_STATIONS_KEY, JSON.stringify(nextStations));
    await AsyncStorage.setItem(HIDDEN_STATIONS_KEY, JSON.stringify(nextHiddenIds));
    setCustomStations(nextStations);
    setHiddenStationIds(nextHiddenIds);
    setFavorites((current) => current.filter((id) => id !== station.id));
    if (selectedStation.id === station.id) {
      const fallback =
        [...RADIO_STATIONS, ...nextStations].find(
          (i) => i.id !== station.id && !nextHiddenIds.includes(i.id),
        ) ?? RADIO_STATIONS[0];
      setSelectedStation(fallback);
      await AsyncStorage.setItem(SELECTED_STATION_KEY, fallback.id);
      player.pause();
    }
  };

  const selectStation = (station: RadioStation) => {
    setLiveListenerCount(null);
    setSelectedStation(station);
    void AsyncStorage.setItem(SELECTED_STATION_KEY, station.id);
    player.replace(station.streamUrl);
    setPlayerVolume(player, getStationVolume(station, volume));
    player.play();
  };

  const startPlayback = () => {
    if (!isPlaying) {
      player.replace(selectedStation.streamUrl);
      setPlayerVolume(player, getStationVolume(selectedStation, volume));
      player.play();
    }
  };

  const stopPlayback = () => player.pause();

  const playNextStation = () => {
    if (visibleStations.length === 0) return;
    const idx = visibleStations.findIndex((s) => s.id === selectedStation.id);
    const next = visibleStations[(idx + 1) % visibleStations.length];
    selectStation(next);
  };

  const playPrevStation = () => {
    if (visibleStations.length === 0) return;
    const idx = visibleStations.findIndex((s) => s.id === selectedStation.id);
    const prev = visibleStations[(idx - 1 + visibleStations.length) % visibleStations.length];
    selectStation(prev);
  };

  const toggleRecording = async () => {
    const recorder = getRadioRecorder();
    if (!recorder) {
      setRecordingMessage("Запись доступна в автономном Android APK");
      return;
    }
    try {
      if (isRecording) {
        await recorder.stopRecording();
        setIsRecording(false);
        setRecordingMessage("Запись сохранена в разделе «Записи»");
      } else {
        await recorder.startRecording(selectedStation.streamUrl, selectedStation.name);
        setRecordingSeconds(0);
        setIsRecording(true);
        setRecordingMessage("Идёт цифровая запись эфира");
      }
    } catch (error) {
      setRecordingMessage(error instanceof Error ? error.message : "Не удалось изменить запись");
    }
  };

  const toggleMute = () => setVolume((v) => (v === 0 ? 1.2 : 0));

  const setSleepTimer = (minutes: number) => {
    setSleepMinutes(minutes);
    setSleepRemaining(minutes * 60);
  };

  const resetStationForm = () => {
    setNewStationName("");
    setNewStationCountry("");
    setNewStationFlag("");
    setNewStationUrl("");
    setStationFormMessage("");
    setIsAddFormOpen(false);
  };

  const addCustomStation = async () => {
    const name = newStationName.trim();
    const country = newStationCountry.trim();
    const streamUrl = newStationUrl.trim();
    if (!name || !country || !streamUrl) {
      setStationFormMessage("Заполни название, страну и ссылку на поток");
      return;
    }
    try {
      const parsed = new URL(streamUrl);
      if (!/^https?:$/.test(parsed.protocol)) throw new Error("protocol");
    } catch {
      setStationFormMessage("Ссылка должна начинаться с http:// или https://");
      return;
    }
    setIsCheckingStation(true);
    setStationFormMessage("Проверяю доступность потока…");
    try {
      if (!(await checkStreamAvailability(streamUrl))) {
        setStationFormMessage("Поток не ответил. Проверь ссылку и попробуй ещё раз");
        return;
      }
      const station: RadioStation = {
        id: `custom-${Date.now()}`,
        name,
        shortName: name.slice(0, 3).toUpperCase(),
        genre: "Моя станция",
        description: `Пользовательская станция · ${country}`,
        location: country,
        country,
        countryFlag: newStationFlag.trim() || "🌐",
        streamUrl,
        accent: "#C58BFF",
      };
      const next = [...customStations, station];
      await AsyncStorage.setItem(CUSTOM_STATIONS_KEY, JSON.stringify(next));
      setCustomStations(next);
      setStationFormMessage("Станция добавлена и доступна для прослушивания");
      setIsAddFormOpen(false);
      setNewStationName("");
      setNewStationCountry("");
      setNewStationFlag("");
      setNewStationUrl("");
    } catch {
      setStationFormMessage("Не удалось проверить поток. Нужна рабочая интернет-ссылка");
    } finally {
      setIsCheckingStation(false);
    }
  };

  async function loadDirectoryCountries() {
    setIsDirectoryLoading(true);
    setDirectoryMessage("");
    try {
      const r = await fetch(
        `${RADIO_BROWSER_API}/json/countries?hidebroken=true&order=stationcount&reverse=true&limit=80`,
      );
      if (!r.ok) throw new Error("countries");
      const payload = await r.json();
      const countries = Array.isArray(payload) ? (payload as DirectoryCountry[]) : [];
      setDirectoryCountries(
        countries.filter(
          (c) =>
            c &&
            typeof c.name === "string" &&
            c.name.length > 0 &&
            Number(c.stationcount) > 0,
        ),
      );
    } catch {
      setDirectoryMessage("Не удалось загрузить список стран. Проверь интернет");
    } finally {
      setIsDirectoryLoading(false);
    }
  }

  const openStationDirectory = () => {
    setIsDirectoryOpen(true);
    if (directoryCountries.length === 0) void loadDirectoryCountries();
  };

  const selectDirectoryCountry = async (country: DirectoryCountry) => {
    setDirectoryCountry(country);
    setDirectoryStations([]);
    setIsDirectoryLoading(true);
    setDirectoryMessage("");
    try {
      const params = new URLSearchParams({
        country: country.name,
        countryExact: "true",
        hidebroken: "true",
        lastcheckok: "1",
        order: "votes",
        reverse: "true",
        limit: "30",
      });
      const r = await fetch(`${RADIO_BROWSER_API}/json/stations/search?${params.toString()}`);
      if (!r.ok) throw new Error("stations");
      const payload = await r.json();
      const stations = Array.isArray(payload) ? (payload as DirectoryStation[]) : [];
      const valid = stations.filter(
        (s) =>
          s &&
          typeof s.stationuuid === "string" &&
          typeof s.name === "string" &&
          s.name.length > 0 &&
          Boolean(s.url_resolved || s.url),
      );
      setDirectoryStations(valid);
      if (valid.length === 0) setDirectoryMessage("В этой стране нет доступных станций");
    } catch {
      setDirectoryMessage("Не удалось загрузить станции этой страны");
    } finally {
      setIsDirectoryLoading(false);
    }
  };

  const addDirectoryStation = async (station: DirectoryStation) => {
    const streamUrl = station.url_resolved || station.url;
    setCheckingDirectoryStation(station.stationuuid);
    setDirectoryMessage(`Проверяю поток: ${station.name}`);
    try {
      if (!(await checkStreamAvailability(streamUrl))) {
        setDirectoryMessage("Поток не ответил. Станция не добавлена — выбери другую");
        return;
      }
      const customStation: RadioStation = {
        id: `directory-${station.stationuuid}`,
        name: station.name.trim(),
        shortName: station.name.trim().slice(0, 3).toUpperCase(),
        genre: station.tags?.split(",")[0]?.trim() || "Радио",
        description: `${station.codec || "Поток"}${station.bitrate ? ` · ${station.bitrate} kbps` : ""}`,
        location: station.country || directoryCountry?.name || "Мир",
        country: station.country || directoryCountry?.name || "Мир",
        countryFlag: countryCodeToFlag(
          station.countrycode || directoryCountry?.countrycode || "",
        ),
        streamUrl,
        accent: "#C58BFF",
        artworkUrl: station.favicon || undefined,
        listenerCount: Number(station.listeners) || 0,
        directoryUuid: station.stationuuid,
      };
      const next = customStations.some((i) => i.id === customStation.id)
        ? customStations
        : [...customStations, customStation];
      await AsyncStorage.setItem(CUSTOM_STATIONS_KEY, JSON.stringify(next));
      setCustomStations(next);
      setStationFormMessage(`Добавлено: ${customStation.name}`);
      setDirectoryMessage(`Добавлено: ${customStation.name}`);
    } catch {
      setDirectoryMessage("Станция не ответила. Выбери другую из списка");
    } finally {
      setCheckingDirectoryStation(null);
    }
  };

  const statusColor = hasError || isPlaying ? COLORS.danger : COLORS.muted;

  return (
    <ScreenContainer containerClassName="bg-[#081B33]" safeAreaClassName="bg-[#081B33]">
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* ===== Header ===== */}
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
            <MaterialIcons
              name={volume === 0 ? "volume-off" : "volume-up"}
              size={24}
              color={volume === 0 ? COLORS.danger : COLORS.teal}
            />
            <View style={[styles.liveDot, { backgroundColor: statusColor }]} />
            <Text style={[styles.liveText, isPlaying && styles.liveTextActive]}>
              {liveListenerCount == null
                ? "НЕТ ДАННЫХ ОНЛАЙН"
                : `${formatListenerCount(liveListenerCount)} СЛУШАТЕЛЕЙ`}
            </Text>
          </Pressable>
        </View>

        {/* ===== Hero (экран воспроизведения) ===== */}
        <ImageBackground
          source={selectedStation.artworkUrl ? { uri: selectedStation.artworkUrl } : undefined}
          imageStyle={styles.heroImage}
          style={styles.heroCard}
        >
          <View pointerEvents="none" style={styles.heroOverlay} />

          <View style={styles.heroTopRow}>
            <View style={styles.onSpeakerBadge}>
              <MaterialIcons name="volume-up" size={14} color={COLORS.teal} />
              <Text style={styles.onSpeakerText}>ON SPEAKER</Text>
            </View>
            <Text style={styles.location}>{selectedStation.location}</Text>
          </View>

          {/* Двойная визуализация */}
          <View style={styles.vizWrap} accessibilityLabel="Визуализация радиосигнала">
            <View style={[styles.vizGlow, isPlaying && styles.vizGlowActive]} />
            <View style={styles.waveRow}>
              {waveAnimations.map((v, index) => {
                const h = 14 + ((index * 17) % 34);
                const isCenter = index >= 11 && index <= 16;
                return (
                  <Animated.View
                    key={`w-${index}`}
                    style={[
                      styles.waveBar,
                      isCenter && styles.waveBarCenter,
                      {
                        height: h,
                        backgroundColor: isPlaying
                          ? isCenter
                            ? COLORS.tealSoft
                            : COLORS.teal
                          : COLORS.border,
                        opacity: isPlaying ? 0.75 : 1,
                        transform: [{ scaleY: v }],
                      },
                    ]}
                  />
                );
              })}
            </View>
            <View style={styles.secondaryWaveRow}>
              {secondaryWave.map((v, index) => (
                <Animated.View
                  key={`s-${index}`}
                  style={[
                    styles.secondaryBar,
                    {
                      backgroundColor: isPlaying ? COLORS.teal : COLORS.border,
                      opacity: isPlaying ? 0.55 : 0.35,
                      transform: [{ scaleY: v }],
                    },
                  ]}
                />
              ))}
            </View>
          </View>

          {/* Now playing */}
          <View style={styles.nowPlaying}>
            <Text style={styles.nowPlayingLabel}>СЕЙЧАС В ЭФИРЕ</Text>
            <Text style={styles.stationName} numberOfLines={1}>
              {selectedStation.name}
            </Text>
            <Text style={styles.stationGenre}>
              {selectedStation.genre.toUpperCase()}
            </Text>
            <Text style={styles.description} numberOfLines={2}>
              {selectedStation.description}
            </Text>
          </View>

          {/* Управление ⏮ ▶ ⏭ */}
          <View style={styles.transport}>
            <Pressable
              onPress={playPrevStation}
              accessibilityLabel="Предыдущая станция"
              style={({ pressed }) => [styles.transportSmall, pressed && styles.pressed]}
            >
              <MaterialIcons name="skip-previous" size={26} color={COLORS.text} />
            </Pressable>
            <Pressable
              onPress={isPlaying ? stopPlayback : startPlayback}
              accessibilityLabel={isPlaying ? "Остановить эфир" : "Запустить эфир"}
              style={({ pressed }) => [styles.playButton, pressed && styles.pressed]}
            >
              <MaterialIcons
                name={isPlaying ? "pause" : "play-arrow"}
                size={36}
                color={COLORS.background}
              />
            </Pressable>
            <Pressable
              onPress={playNextStation}
              accessibilityLabel="Следующая станция"
              style={({ pressed }) => [styles.transportSmall, pressed && styles.pressed]}
            >
              <MaterialIcons name="skip-next" size={26} color={COLORS.text} />
            </Pressable>
          </View>

          {isBuffering && (
            <View style={styles.bufferingRow}>
              <Animated.View style={[styles.bufferingDot, { transform: [{ scale: pulseAnim }] }]} />
              <Text style={styles.bufferingText}>Буферизация эфира…</Text>
            </View>
          )}

          {hasError && (
            <Text style={styles.errorText}>
              Поток временно недоступен. Проверь интернет и попробуй ещё раз.
            </Text>
          )}

          {/* FAB записи — круглая, справа снизу */}
          <Animated.View
            style={[
              styles.recordFab,
              isRecording && styles.recordFabActive,
              { transform: [{ scale: pulseAnim }] },
            ]}
          >
            <Pressable
              onPress={() => void toggleRecording()}
              accessibilityRole="button"
              accessibilityLabel={isRecording ? "Остановить запись" : "Начать запись"}
              style={({ pressed }) => [styles.recordFabInner, pressed && styles.pressed]}
            >
              <MaterialIcons
                name={isRecording ? "stop" : "fiber-manual-record"}
                size={22}
                color={isRecording ? COLORS.text : COLORS.danger}
              />
            </Pressable>
            {isRecording && (
              <Text style={styles.recordTimer}>{formatClock(recordingSeconds)}</Text>
            )}
          </Animated.View>
        </ImageBackground>

        {!!recordingMessage && <Text style={styles.recordingHint}>{recordingMessage}</Text>}

        {/* ===== Панель громкость ↔ поиск ===== */}
        <View style={styles.controlPager} {...controlPanHandlers}>
          <View style={styles.swipeHint}>
            <Text style={styles.swipeHintText}>
              {controlPage === 0 ? "ГРОМКОСТЬ" : "ПОИСК СТАНЦИЙ"}
            </Text>
            <Text style={styles.swipeHintArrow}>
              {controlPage === 0 ? "поиск  →" : "←  громкость"}
            </Text>
          </View>

          {controlPage === 0 ? (
            <View style={styles.controlsPanel}>
              <View style={styles.controlHeader}>
                <View>
                  <Text style={styles.sectionLabel}>УРОВЕНЬ ЗВУКА</Text>
                  <Text style={styles.volumeValue}>{Math.round(volume * 100)}%</Text>
                </View>
                <MaterialIcons
                  name={volume === 0 ? "volume-off" : "volume-up"}
                  size={24}
                  color={COLORS.teal}
                />
              </View>
              <View style={styles.volumeRow}>
                {VOLUME_LEVELS.map((level) => (
                  <Pressable
                    key={level}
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
              <Text style={styles.speakerHint}>
                Звук направлен на основной динамик телефона.
              </Text>
            </View>
          ) : (
            <View style={styles.controlsPanel}>
              <View style={styles.controlHeader}>
                <View>
                  <Text style={styles.sectionLabel}>НАЙТИ РАДИОСТАНЦИЮ</Text>
                  <Text style={styles.volumeValue}>{visibleStations.length} найдено</Text>
                </View>
                <MaterialIcons name="search" size={24} color={COLORS.teal} />
              </View>
              <View style={styles.searchInputWrap}>
                <MaterialIcons name="search" size={18} color={COLORS.muted} />
                <TextInput
                  value={stationQuery}
                  onChangeText={setStationQuery}
                  placeholder="Название, жанр или страна…"
                  placeholderTextColor={COLORS.muted}
                  style={styles.searchInput}
                  autoCorrect={false}
                />
                {!!stationQuery && (
                  <Pressable onPress={() => setStationQuery("")} hitSlop={8}>
                    <MaterialIcons name="close" size={18} color={COLORS.muted} />
                  </Pressable>
                )}
              </View>
            </View>
          )}

          <View style={styles.pagerDots}>
            <Pressable
              onPress={() => setControlPage(0)}
              style={[styles.pagerDot, controlPage === 0 && styles.pagerDotActive]}
            />
            <Pressable
              onPress={() => setControlPage(1)}
              style={[styles.pagerDot, controlPage === 1 && styles.pagerDotActive]}
            />
          </View>
        </View>

        {/* ===== Таймер сна ===== */}
        <View style={styles.sleepPanel}>
          <View style={styles.controlHeader}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <MaterialIcons name="bedtime" size={18} color={COLORS.teal} />
              <Text style={styles.sectionLabel}>ТАЙМЕР СНА</Text>
            </View>
            <Text style={styles.sleepValue}>
              {sleepMinutes === 0 ? "ВЫКЛ" : formatClock(sleepRemaining)}
            </Text>
          </View>
          <View style={styles.sleepRow}>
            {SLEEP_TIMER_OPTIONS.map((m) => (
              <Pressable
                key={m}
                onPress={() => setSleepTimer(m)}
                style={({ pressed }) => [
                  styles.sleepChip,
                  sleepMinutes === m && styles.sleepChipActive,
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  style={[styles.sleepChipText, sleepMinutes === m && styles.sleepChipTextActive]}
                >
                  {m === 0 ? "выкл" : `${m}м`}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        {/* ===== Каталог (3 страницы свайпом) ===== */}
        <View style={styles.catalogPager} {...catalogPanHandlers}>
          <View style={styles.swipeHint}>
            <Text style={styles.swipeHintText}>
              {catalogPage === 0
                ? "КАТАЛОГ СТАНЦИЙ"
                : catalogPage === 1
                ? "СТАНЦИИ ПО СТРАНАМ"
                : "ИЗБРАННЫЕ СТАНЦИИ"}
            </Text>
            <Text style={styles.swipeHintArrow}>←  свайп  →</Text>
          </View>

          <View style={styles.catalogHeader}>
            <View>
              <Text style={styles.sectionLabel}>КАТАЛОГ</Text>
              <Text style={styles.catalogTitle}>Выбери волну</Text>
            </View>
            <View style={styles.filterRow}>
              <Pressable
                onPress={() => {
                  changeCatalogPage(1);
                  openStationDirectory();
                }}
                style={[styles.addStationButton, catalogPage === 1 && styles.filterButtonActive]}
              >
                <MaterialIcons name="public" size={16} color={COLORS.teal} />
              </Pressable>
              <Pressable
                onPress={() => {
                  changeCatalogPage(0);
                  setIsAddFormOpen((o) => !o);
                }}
                style={[styles.addStationButton, isAddFormOpen && styles.filterButtonActive]}
              >
                <MaterialIcons name="add" size={16} color={COLORS.teal} />
              </Pressable>
              {(["all", "favorites"] as Filter[]).map((item) => (
                <Pressable
                  key={item}
                  onPress={() => changeCatalogPage(item === "favorites" ? 2 : 0)}
                  style={[
                    styles.filterButton,
                    catalogPage === (item === "favorites" ? 2 : 0) && styles.filterButtonActive,
                  ]}
                >
                  <Text style={[styles.filterText, filter === item && styles.filterTextActive]}>
                    {item === "all" ? "Все" : "Избранное"}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          {isDirectoryOpen && (
            <View style={styles.directoryCard}>
              <View style={styles.directoryHeader}>
                <View>
                  <Text style={styles.addStationTitle}>Станции по странам</Text>
                  <Text style={styles.addStationHint}>Выбери страну и добавь доступное радио</Text>
                </View>
                <Pressable onPress={() => setIsDirectoryOpen(false)} hitSlop={8}>
                  <MaterialIcons name="close" size={21} color={COLORS.muted} />
                </Pressable>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.countryFilters}
              >
                {visibleDirectoryCountries.map((c) => (
                  <Pressable
                    key={`${c.countrycode}-${c.name}`}
                    onPress={() => void selectDirectoryCountry(c)}
                    style={[
                      styles.countryFilterButton,
                      directoryCountry?.name === c.name && styles.countryFilterButtonActive,
                    ]}
                  >
                    <Text style={styles.countryFilterFlag}>{countryCodeToFlag(c.countrycode)}</Text>
                    <Text
                      style={[
                        styles.countryFilterText,
                        directoryCountry?.name === c.name && styles.countryFilterTextActive,
                      ]}
                    >
                      {c.name}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
              <TextInput
                value={directoryCountryQuery}
                onChangeText={setDirectoryCountryQuery}
                placeholder="Найти страну…"
                placeholderTextColor={COLORS.muted}
                style={styles.directorySearchInput}
              />
              {directoryCountry && directoryStations.length > 0 && (
                <TextInput
                  value={directoryStationQuery}
                  onChangeText={setDirectoryStationQuery}
                  placeholder={`Найти станцию в «${directoryCountry.name}»…`}
                  placeholderTextColor={COLORS.muted}
                  style={styles.directorySearchInput}
                />
              )}
              {isDirectoryLoading && (
                <Text style={styles.stationFormMessage}>Загружаю доступные станции…</Text>
              )}
              {!!directoryMessage && (
                <Text style={styles.stationFormMessage}>{directoryMessage}</Text>
              )}
              {visibleDirectoryStations.map((s) => {
                const stationId = `directory-${s.stationuuid}`;
                const already = customStations.some((i) => i.id === stationId);
                return (
                  <View key={s.stationuuid} style={styles.directoryStationRow}>
                    <View style={styles.directoryStationInfo}>
                      <Text numberOfLines={1} style={styles.directoryStationName}>
                        {s.name}
                      </Text>
                      <Text numberOfLines={1} style={styles.stationRowMeta}>
                        {s.codec || "поток"}
                        {s.bitrate ? ` · ${s.bitrate} kbps` : ""}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => void addDirectoryStation(s)}
                      disabled={already || checkingDirectoryStation !== null}
                      style={[
                        styles.directoryAddButton,
                        (already || checkingDirectoryStation !== null) && styles.disabledButton,
                      ]}
                    >
                      <MaterialIcons
                        name={
                          already
                            ? "check"
                            : checkingDirectoryStation === s.stationuuid
                            ? "hourglass-top"
                            : "add"
                        }
                        size={18}
                        color={COLORS.background}
                      />
                      <Text style={styles.directoryAddText}>
                        {already
                          ? "ДОБАВЛЕНО"
                          : checkingDirectoryStation === s.stationuuid
                          ? "ПРОВЕРКА…"
                          : "ДОБАВИТЬ"}
                      </Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          )}

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.countryFilters}
          >
            {countryOptions.map((country) => {
              const cs = [...RADIO_STATIONS, ...customStations].find((s) => s.country === country);
              return (
                <Pressable
                  key={country}
                  onPress={() => setCountryFilter(country)}
                  style={[
                    styles.countryFilterButton,
                    countryFilter === country && styles.countryFilterButtonActive,
                  ]}
                >
                  {country !== "Все страны" && (
                    <Text style={styles.countryFilterFlag}>{cs?.countryFlag ?? "🌐"}</Text>
                  )}
                  <Text
                    style={[
                      styles.countryFilterText,
                      countryFilter === country && styles.countryFilterTextActive,
                    ]}
                  >
                    {country}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {isAddFormOpen && (
            <View style={styles.addStationCard}>
              <Text style={styles.addStationTitle}>Добавить свою волну</Text>
              <Text style={styles.addStationHint}>Поток проверится перед сохранением</Text>
              <TextInput
                value={newStationName}
                onChangeText={setNewStationName}
                placeholder="Название радио"
                placeholderTextColor={COLORS.muted}
                style={styles.stationInput}
              />
              <View style={styles.stationInputRow}>
                <TextInput
                  value={newStationCountry}
                  onChangeText={setNewStationCountry}
                  placeholder="Страна"
                  placeholderTextColor={COLORS.muted}
                  style={[styles.stationInput, styles.stationCountryInput]}
                />
                <TextInput
                  value={newStationFlag}
                  onChangeText={setNewStationFlag}
                  placeholder="🇬🇷"
                  placeholderTextColor={COLORS.muted}
                  style={[styles.stationInput, styles.stationFlagInput]}
                  maxLength={4}
                />
              </View>
              <TextInput
                value={newStationUrl}
                onChangeText={setNewStationUrl}
                placeholder="https://... поток MP3/AAC"
                placeholderTextColor={COLORS.muted}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                style={styles.stationInput}
              />
              <View style={styles.addStationActions}>
                <Pressable onPress={resetStationForm} style={styles.cancelButton}>
                  <Text style={styles.cancelButtonText}>Отмена</Text>
                </Pressable>
                <Pressable
                  onPress={() => void addCustomStation()}
                  disabled={isCheckingStation}
                  style={[styles.saveStationButton, isCheckingStation && styles.disabledButton]}
                >
                  <MaterialIcons name="wifi" size={17} color={COLORS.background} />
                  <Text style={styles.saveStationButtonText}>
                    {isCheckingStation ? "ПРОВЕРКА…" : "ПРОВЕРИТЬ И ДОБАВИТЬ"}
                  </Text>
                </Pressable>
              </View>
              {!!stationFormMessage && (
                <Text style={styles.stationFormMessage}>{stationFormMessage}</Text>
              )}
            </View>
          )}

          <View style={styles.stationList}>
            {visibleStations.length === 0 ? (
              <View style={styles.emptyState}>
                <MaterialIcons name="search-off" size={24} color={COLORS.muted} />
                <Text style={styles.emptyText}>
                  {stationQuery
                    ? `По запросу «${stationQuery}» ничего не найдено.`
                    : "Добавь станции в избранное, чтобы увидеть их здесь."}
                </Text>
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
                      <Text style={[styles.stationAvatarText, { color: station.accent }]}>
                        {station.shortName}
                      </Text>
                    </View>
                    <View style={styles.stationInfo}>
                      <Text style={styles.stationRowName}>{station.name}</Text>
                      <Text style={styles.stationRowMeta}>
                        {station.genre}  ·  {station.location}
                      </Text>
                    </View>
                    <Text style={styles.stationFlag}>{station.countryFlag}</Text>
                    <Pressable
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
                    <Pressable
                      hitSlop={10}
                      onPress={(e) => {
                        e.stopPropagation();
                        void deleteStation(station);
                      }}
                      style={styles.deleteStationButton}
                    >
                      <MaterialIcons name="delete-outline" size={21} color={COLORS.danger} />
                    </Pressable>
                    {isSelected && <View style={styles.selectedMark} />}
                  </Pressable>
                );
              })
            )}
          </View>

          <View style={styles.catalogPageDots}>
            {[0, 1, 2].map((p) => (
              <View key={p} style={[styles.pagerDot, catalogPage === p && styles.pagerDotActive]} />
            ))}
          </View>
        </View>

        <Text style={styles.footerNote}>
          Интернет-радио · нужен мобильный интернет или Wi‑Fi
        </Text>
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
  liveTextActive: {
    color: COLORS.danger,
  },

  /* ===== Hero / экран воспроизведения ===== */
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
    overflow: "hidden",
  },
  heroImage: {
    borderRadius: 26,
    opacity: 0.42,
  },
  heroOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(8, 27, 51, 0.72)",
    borderRadius: 26,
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

  /* визуализация */
  vizWrap: {
    marginTop: 20,
    marginBottom: 16,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  vizGlow: {
    position: "absolute",
    left: "15%",
    right: "15%",
    top: "50%",
    height: 2,
    borderRadius: 2,
    backgroundColor: COLORS.border,
    opacity: 0.6,
  },
  vizGlowActive: {
    backgroundColor: COLORS.teal,
    opacity: 0.9,
    shadowColor: COLORS.teal,
    shadowOpacity: 1,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
  waveRow: {
    height: 62,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    width: "100%",
  },
  waveBar: {
    width: 3,
    borderRadius: 4,
    zIndex: 1,
  },
  waveBarCenter: {
    width: 4,
    shadowColor: COLORS.tealSoft,
    shadowOpacity: 0.55,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 0 },
    elevation: 3,
  },
  secondaryWaveRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    marginTop: 8,
    height: 20,
  },
  secondaryBar: {
    width: 3,
    height: 18,
    borderRadius: 2,
  },

  nowPlaying: {
    marginTop: 4,
  },
  nowPlayingLabel: {
    color: COLORS.teal,
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.6,
    marginBottom: 6,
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
    fontSize: 13,
    lineHeight: 19,
    marginTop: 8,
    maxWidth: 320,
  },

  /* transport */
  transport: {
    marginTop: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 22,
  },
  transportSmall: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(8, 27, 51, 0.55)",
  },
  playButton: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: COLORS.teal,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: COLORS.teal,
    shadowOpacity: 0.5,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },

  bufferingRow: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  bufferingDot: {
    width: 8,
    height: 8,
    borderRadius: 8,
    backgroundColor: COLORS.teal,
  },
  bufferingText: {
    color: COLORS.tealSoft,
    fontSize: 11,
    fontWeight: "700",
  },

  errorText: {
    color: COLORS.danger,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 12,
    textAlign: "center",
  },

  /* FAB записи — круглая, справа снизу */
  recordFab: {
    position: "absolute",
    right: 14,
    bottom: 14,
    alignItems: "center",
    gap: 4,
  },
  recordFabActive: {
    shadowColor: COLORS.danger,
    shadowOpacity: 0.7,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
  recordFabInner: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: "rgba(8, 27, 51, 0.9)",
    borderWidth: 1.5,
    borderColor: COLORS.danger,
    alignItems: "center",
    justifyContent: "center",
  },
  recordTimer: {
    color: COLORS.danger,
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 0.8,
  },
  recordingHint: {
    color: COLORS.tealSoft,
    fontSize: 10,
    lineHeight: 15,
    textAlign: "center",
  },

  /* ===== Панель громкость ↔ поиск ===== */
  controlPager: {
    borderRadius: 20,
    backgroundColor: "#0A2340",
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 8,
  },
  controlsPanel: {
    paddingVertical: 4,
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
    marginTop: 8,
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
  searchInputWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    marginTop: 10,
  },
  searchInput: {
    flex: 1,
    color: COLORS.text,
    fontSize: 13,
  },
  pagerDots: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 8,
  },
  pagerDot: {
    width: 6,
    height: 6,
    borderRadius: 6,
    backgroundColor: COLORS.border,
  },
  pagerDotActive: {
    backgroundColor: COLORS.teal,
    width: 18,
  },
  swipeHint: {
    minHeight: 25,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 2,
  },
  swipeHintText: {
    color: COLORS.muted,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.3,
  },
  swipeHintArrow: {
    color: COLORS.teal,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.8,
  },

  /* ===== Таймер сна ===== */
  sleepPanel: {
    borderRadius: 20,
    backgroundColor: "#0A2340",
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  sleepValue: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "800",
  },
  sleepRow: {
    flexDirection: "row",
    gap: 7,
    marginTop: 10,
  },
  sleepChip: {
    flex: 1,
    minHeight: 34,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
  },
  sleepChipActive: {
    backgroundColor: COLORS.panelRaised,
    borderColor: COLORS.teal,
  },
  sleepChipText: {
    color: COLORS.muted,
    fontSize: 11,
    fontWeight: "800",
  },
  sleepChipTextActive: {
    color: COLORS.tealSoft,
  },

  /* ===== Каталог ===== */
  catalogPager: {
    gap: 12,
  },
  catalogPageDots: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
    marginTop: 4,
  },
  catalogHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    gap: 12,
    marginTop: 2,
  },
  addStationButton: {
    width: 32,
    height: 32,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
  },
  addStationCard: {
    borderRadius: 20,
    backgroundColor: COLORS.panel,
    borderWidth: 1,
    borderColor: COLORS.teal,
    padding: 15,
    gap: 9,
  },
  directoryCard: {
    borderRadius: 20,
    backgroundColor: COLORS.panel,
    borderWidth: 1,
    borderColor: COLORS.teal,
    padding: 15,
    gap: 10,
  },
  directoryHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
  },
  directorySearchInput: {
    minHeight: 42,
    borderRadius: 12,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    color: COLORS.text,
    paddingHorizontal: 12,
    fontSize: 12,
  },
  directoryStationRow: {
    minHeight: 54,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingTop: 8,
  },
  directoryStationInfo: { flex: 1 },
  directoryStationName: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "800",
  },
  directoryAddButton: {
    minHeight: 34,
    borderRadius: 10,
    backgroundColor: COLORS.teal,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingHorizontal: 8,
  },
  directoryAddText: {
    color: COLORS.background,
    fontSize: 9,
    fontWeight: "900",
  },
  addStationTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "800",
  },
  addStationHint: {
    color: COLORS.muted,
    fontSize: 11,
    marginTop: -4,
  },
  stationInputRow: {
    flexDirection: "row",
    gap: 8,
  },
  stationInput: {
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    color: COLORS.text,
    paddingHorizontal: 12,
    fontSize: 12,
  },
  stationCountryInput: { flex: 1 },
  stationFlagInput: {
    width: 58,
    textAlign: "center",
    paddingHorizontal: 4,
    fontSize: 19,
  },
  addStationActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  cancelButton: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelButtonText: {
    color: COLORS.muted,
    fontSize: 11,
    fontWeight: "800",
  },
  saveStationButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: COLORS.teal,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  disabledButton: { opacity: 0.55 },
  saveStationButtonText: {
    color: COLORS.background,
    fontSize: 10,
    fontWeight: "900",
  },
  stationFormMessage: {
    color: COLORS.tealSoft,
    fontSize: 11,
    lineHeight: 16,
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
  countryFilters: {
    gap: 7,
    paddingRight: 8,
  },
  countryFilterButton: {
    minHeight: 34,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 11,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  countryFilterButtonActive: {
    backgroundColor: COLORS.panelRaised,
    borderColor: COLORS.teal,
  },
  countryFilterFlag: { fontSize: 16 },
  countryFilterText: {
    color: COLORS.muted,
    fontSize: 11,
    fontWeight: "700",
  },
  countryFilterTextActive: { color: COLORS.tealSoft },
  stationList: { gap: 9 },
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
  stationInfo: { flex: 1 },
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
  favoriteButton: { padding: 6 },
  deleteStationButton: {
    padding: 6,
    marginLeft: -5,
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
  pressed: { opacity: 0.76 },
});
