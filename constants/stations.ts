export type RadioStation = {
  id: string;
  name: string;
  shortName: string;
  genre: string;
  description: string;
  location: string;
  streamUrl: string;
  accent: string;
};

export const RADIO_STATIONS: RadioStation[] = [
  {
    id: "radio-paradise",
    name: "Radio Paradise",
    shortName: "RP",
    genre: "Eclectic",
    description: "Кинематографичный микс рока, электроники и новых открытий без рекламы.",
    location: "Worldwide",
    streamUrl: "https://stream.radioparadise.com/aac-320",
    accent: "#27D3C2",
  },
  {
    id: "groove-salad",
    name: "Groove Salad",
    shortName: "GS",
    genre: "Chill / Downtempo",
    description: "Спокойный электронный поток для работы, дороги и вечернего эфира.",
    location: "SomaFM",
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
    streamUrl: "https://ice1.somafm.com/defcon-128-mp3",
    accent: "#B179FF",
  },
];
