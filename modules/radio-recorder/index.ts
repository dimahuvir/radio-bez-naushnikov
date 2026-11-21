import { Platform } from "react-native";
import { requireNativeModule } from "expo-modules-core";

export type RadioRecording = {
  uri: string;
  name: string;
  title: string;
  station: string;
  size: number;
  createdAt: number;
};

export type NativeRecorder = {
  startRecording(url: string, stationName: string): Promise<{ uri: string }>;
  stopRecording(): Promise<{ uri: string | null }>;
  getStatus(): Promise<{
    recording: boolean;
    uri: string | null;
    title: string;
    startedAt: number;
  }>;
  listRecordings(): Promise<RadioRecording[]>;
  deleteRecording(uri: string): Promise<void>;
};

let nativeRecorder: NativeRecorder | null | undefined;

export function getRadioRecorder(): NativeRecorder | null {
  if (Platform.OS !== "android") return null;
  if (nativeRecorder === undefined) {
    try {
      nativeRecorder = requireNativeModule<NativeRecorder>("RadioRecorder");
    } catch {
      nativeRecorder = null;
    }
  }
  return nativeRecorder;
}
