export type RadioStation = {
  id: string;
  name: string;
  shortName: string;
  genre: string;
  description: string;
  location: string;
  country: string;
  countryFlag: string;
  streamUrl: string;
  accent: string;
  artworkUrl?: string;
  listenerCount?: number;
  directoryUuid?: string;
};

export const RADIO_STATIONS: RadioStation[] = [
  {
    id: "us-only-rap-radio",
    name: "I♥ US Only Rap",
    shortName: "RAP",
    genre: "Rap · Trap",
    description: "Современный US-rap, trap и hip-hop 24/7 от I Love Music.",
    location: "I Love Music",
    country: "США",
    countryFlag: "🇺🇸",
    streamUrl: "https://play.ilovemusic.de/ilm_iloveusonlyrapradio/",
    accent: "#FF6B8A",
  },
  {
    id: "radio-paradise",
    name: "Radio Paradise",
    shortName: "RP",
    genre: "Eclectic",
    description: "Кинематографичный микс рока, электроники и новых открытий без рекламы.",
    location: "Worldwide",
    country: "Мир",
    countryFlag: "🌐",
    streamUrl: "https://stream.radioparadise.com/aac-320",
    accent: "#27D3C2",
  },
  {
    id: "ertnews-radio",
    name: "ERTNEWS RADIO",
    shortName: "ERT",
    genre: "Greek News",
    description: "Греческие новости, аналитика и разговорные программы ERT из Афин.",
    location: "Афины · ERT",
    country: "Греция",
    countryFlag: "🇬🇷",
    streamUrl: "https://radiostreaming.ert.gr/ert-proto",
    accent: "#F2B84B",
  },
  {
    id: "groove-salad",
    name: "Groove Salad",
    shortName: "GS",
    genre: "Chill / Downtempo",
    description: "Спокойный электронный поток для работы, дороги и вечернего эфира.",
    location: "SomaFM",
    country: "США",
    countryFlag: "🇺🇸",
    streamUrl: "https://ice1.somafm.com/groovesalad-128-mp3",
    accent: "#6E9BFF",
  },
  {
    id: "defcon-radio",
    name: "DEF CON Radio",
    shortName: "DC",
    genre: "Electronic",
    description: "Энергичный электронный канал с атмосферой хакерских конференций.",
    location: "SomaFM",
    country: "США",
    countryFlag: "🇺🇸",
    streamUrl: "https://ice1.somafm.com/defcon-128-mp3",
    accent: "#B179FF",
  },
];
