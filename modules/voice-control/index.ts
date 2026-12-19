import { Platform } from "react-native";
import { requireNativeModule } from "expo-modules-core";

export type VoiceResultEvent = { text: string };
export type VoiceErrorEvent = { message: string };
export type VoiceEvents = {
  onVoiceResult: (event: VoiceResultEvent) => void;
  onVoiceError: (event: VoiceErrorEvent) => void;
  onVoiceState: (event: { state: "idle" | "listening" | "speaking" | "processing" }) => void;
};
export type NativeVoiceControl = {
  startListening(languageTag?: string): Promise<void>;
  stopListening(): Promise<void>;
};
export type VoiceEventSource = {
  addListener<EventName extends keyof VoiceEvents>(
    eventName: EventName,
    listener: VoiceEvents[EventName],
  ): { remove(): void };
};

let nativeVoice: NativeVoiceControl | null | undefined;
let voiceEvents: VoiceEventSource | null | undefined;

export function getVoiceControl(): NativeVoiceControl | null {
  if (Platform.OS !== "android") return null;
  if (nativeVoice === undefined) {
    try {
      nativeVoice = requireNativeModule<NativeVoiceControl>("VoiceControl");
    } catch {
      nativeVoice = null;
    }
  }
  return nativeVoice;
}

export function getVoiceEvents(): VoiceEventSource | null {
  const native = getVoiceControl();
  if (!native) return null;
  if (voiceEvents === undefined) {
    voiceEvents = native as unknown as VoiceEventSource;
  }
  return voiceEvents ?? null;
}
