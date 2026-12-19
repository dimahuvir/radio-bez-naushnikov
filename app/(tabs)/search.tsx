import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { ScreenContainer } from "@/components/screen-container";
import { type RadioStation } from "@/constants/stations";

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
const CUSTOM_STATIONS_KEY = "radio-custom-stations";
const RADIO_BROWSER_API = "https://all.api.radio-browser.info";

type SearchStation = {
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

function flag(code: string) {
  const normalized = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(normalized)) return "🌐";
  return [...normalized].map((letter) => String.fromCodePoint(letter.charCodeAt(0) + 127397)).join("");
}

export default function SearchScreen() {
  const [query, setQuery] = useState("");
  const [country, setCountry] = useState("");
  const [stations, setStations] = useState<SearchStation[]>([]);
  const [customStations, setCustomStations] = useState<RadioStation[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("Введи название, жанр или страну");
  const [addingId, setAddingId] = useState<string | null>(null);

  useEffect(() => {
    void AsyncStorage.getItem(CUSTOM_STATIONS_KEY).then((saved) => {
      if (!saved) return;
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setCustomStations(parsed as RadioStation[]);
      } catch {
        // Ignore malformed local station storage.
      }
    });
  }, []);

  const searchStations = async () => {
    const searchQuery = query.trim();
    const searchCountry = country.trim();
    if (!searchQuery && !searchCountry) {
      setMessage("Введи название, жанр или страну");
      return;
    }
    setLoading(true);
    setMessage("Ищу станции по всему миру…");
    try {
      const params = new URLSearchParams({
        hidebroken: "true",
        lastcheckok: "1",
        order: "votes",
        reverse: "true",
        limit: "40",
      });
      if (searchQuery) params.set("name", searchQuery);
      if (searchCountry) params.set("country", searchCountry);
      const response = await fetch(`${RADIO_BROWSER_API}/json/stations/search?${params.toString()}`);
      if (!response.ok) throw new Error("search");
      const payload = await response.json();
      const valid = Array.isArray(payload)
        ? (payload as SearchStation[]).filter((station) => Boolean(station?.stationuuid && (station.url_resolved || station.url)))
        : [];
      setStations(valid);
      setMessage(valid.length ? `Найдено станций: ${valid.length}` : "Ничего не найдено. Попробуй другой запрос");
    } catch {
      setMessage("Не удалось загрузить станции. Проверь интернет и повтори поиск");
    } finally {
      setLoading(false);
    }
  };

  const addStation = async (station: SearchStation) => {
    const id = `directory-${station.stationuuid}`;
    if (customStations.some((item) => item.id === id)) return;
    setAddingId(station.stationuuid);
    const streamUrl = station.url_resolved || station.url;
    const newStation: RadioStation = {
      id,
      name: station.name.trim(),
      shortName: station.name.trim().slice(0, 3).toUpperCase(),
      genre: station.tags?.split(",")[0]?.trim() || "Радио",
      description: `${station.codec || "Поток"}${station.bitrate ? ` · ${station.bitrate} kbps` : ""}`,
      location: station.country || "Мир",
      country: station.country || "Мир",
      countryFlag: flag(station.countrycode),
      streamUrl,
      accent: COLORS.teal,
      artworkUrl: station.favicon || undefined,
      listenerCount: Number(station.listeners) || 0,
      directoryUuid: station.stationuuid,
    };
    const next = [...customStations, newStation];
    await AsyncStorage.setItem(CUSTOM_STATIONS_KEY, JSON.stringify(next));
    setCustomStations(next);
    setAddingId(null);
  };

  return (
    <ScreenContainer containerClassName="bg-[#081B33]" safeAreaClassName="bg-[#081B33]">
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>МИРОВОЙ КАТАЛОГ</Text>
            <Text style={styles.title}>Найди волну.</Text>
          </View>
          <MaterialIcons name="public" size={29} color={COLORS.teal} />
        </View>
        <View style={styles.searchCard}>
          <Text style={styles.cardTitle}>Поиск радиостанций по всему миру</Text>
          <Text style={styles.cardHint}>Ищи по названию или оставь название пустым и укажи страну.</Text>
          <View style={styles.inputWrap}>
            <MaterialIcons name="search" size={19} color={COLORS.teal} />
            <TextInput value={query} onChangeText={setQuery} onSubmitEditing={() => void searchStations()} placeholder="Название или жанр" placeholderTextColor={COLORS.muted} style={styles.input} returnKeyType="search" />
          </View>
          <View style={styles.countryRow}>
            <TextInput value={country} onChangeText={setCountry} onSubmitEditing={() => void searchStations()} placeholder="Страна, например Greece" placeholderTextColor={COLORS.muted} style={[styles.input, styles.countryInput]} />
            <Pressable onPress={() => void searchStations()} disabled={loading} style={[styles.searchButton, loading && styles.disabled]}>
              <MaterialIcons name="search" size={19} color={COLORS.background} />
              <Text style={styles.searchButtonText}>{loading ? "…" : "ИСКАТЬ"}</Text>
            </Pressable>
          </View>
          <Text style={styles.message}>{message}</Text>
        </View>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionLabel}>РЕЗУЛЬТАТЫ</Text>
          <Text style={styles.sectionCount}>{stations.length}</Text>
        </View>
        <View style={styles.resultsCard}>
          {stations.map((station) => {
            const added = customStations.some((item) => item.id === `directory-${station.stationuuid}`);
            return (
              <View key={station.stationuuid} style={styles.stationRow}>
                <Text style={styles.flag}>{flag(station.countrycode)}</Text>
                <View style={styles.stationInfo}>
                  <Text numberOfLines={1} style={styles.stationName}>{station.name}</Text>
                  <Text numberOfLines={1} style={styles.stationMeta}>{station.country || "Мир"} · {station.tags?.split(",")[0] || station.codec || "радио"}</Text>
                </View>
                <Pressable onPress={() => void addStation(station)} disabled={added || addingId !== null} style={[styles.addButton, (added || addingId !== null) && styles.disabled]}>
                  <MaterialIcons name={added ? "check" : "add"} size={19} color={COLORS.background} />
                </Pressable>
              </View>
            );
          })}
          {!stations.length && <Text style={styles.emptyText}>Результаты появятся здесь после поиска.</Text>}
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 34, gap: 18 },
  header: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" },
  eyebrow: { color: COLORS.teal, fontSize: 11, fontWeight: "800", letterSpacing: 1.8 },
  title: { color: COLORS.text, fontSize: 34, fontWeight: "800", letterSpacing: -1.2, marginTop: 5 },
  searchCard: { backgroundColor: COLORS.panel, borderRadius: 22, borderWidth: 1, borderColor: COLORS.border, padding: 16 },
  cardTitle: { color: COLORS.text, fontSize: 18, fontWeight: "800" },
  cardHint: { color: COLORS.muted, fontSize: 12, lineHeight: 18, marginTop: 6 },
  inputWrap: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 46, borderRadius: 13, backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: 12, marginTop: 14 },
  input: { flex: 1, color: COLORS.text, fontSize: 13, paddingVertical: 11 },
  countryRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 9 },
  countryInput: { minHeight: 46, borderRadius: 13, backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: 12 },
  searchButton: { height: 46, borderRadius: 13, backgroundColor: COLORS.teal, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingHorizontal: 13 },
  searchButtonText: { color: COLORS.background, fontSize: 10, fontWeight: "900", letterSpacing: 0.7 },
  disabled: { opacity: 0.5 },
  message: { color: COLORS.tealSoft, fontSize: 11, lineHeight: 16, marginTop: 10 },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sectionLabel: { color: COLORS.muted, fontSize: 10, fontWeight: "900", letterSpacing: 1.5 },
  sectionCount: { color: COLORS.teal, fontSize: 18, fontWeight: "800" },
  resultsCard: { backgroundColor: COLORS.panel, borderRadius: 18, borderWidth: 1, borderColor: COLORS.border, overflow: "hidden" },
  stationRow: { minHeight: 68, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  flag: { fontSize: 22, width: 32, textAlign: "center" },
  stationInfo: { flex: 1 },
  stationName: { color: COLORS.text, fontSize: 13, fontWeight: "800" },
  stationMeta: { color: COLORS.muted, fontSize: 10, marginTop: 4 },
  addButton: { width: 36, height: 36, borderRadius: 12, backgroundColor: COLORS.teal, alignItems: "center", justifyContent: "center" },
  emptyText: { color: COLORS.muted, fontSize: 13, lineHeight: 19, textAlign: "center", padding: 28 },
});
