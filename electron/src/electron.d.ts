import type { MoodmElectronApi } from "../electron/preload";

declare global {
  interface Window {
    moodmElectron?: MoodmElectronApi;
  }
}

export {};
