import { useEffect, useRef, useState } from "react";
import { HashRouter } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { ToastProvider, AppleEmojiProvider, RootErrorBoundary } from "@/shared/ui";
import { useWindowDrag } from "@/shared/hooks";
import { useAppIconSync } from "@/features/player";
import { usePlayerStore } from "@/features/player/store/playerStore";
import { I18nProvider } from "@/languages";
import { AuthLock, MeshChallengeOverlay, useAuthStore } from "@/features/auth";
import { CoverSwRegistrar } from "@/features/covers";
import { usePresenceSync } from "@/shared/presence";
import { useThemeCustomizationSync } from "@/features/settings";
import { useTouchBarSync } from "@/features/touchbar";
import { OverlayPlayer } from "@/features/overlay";
import MoodmWidget from "@/features/moodm/MoodmWidget";
import { useOverlaySettingsStore } from "@/features/overlay/store/overlaySettingsStore";
import { NovaWidget, useNovaSync } from "@/features/nova";
import { AppRoutes } from "./routes";
import DeeplinkHandler from "./DeeplinkHandler";
import EnvironmentWarning from "./EnvironmentWarning";
import { ConnectivityWall } from "@/features/connectivity";
import { MoodmAppearanceProvider } from "@/themes/ThemeProvider";
import "./globals.css";

function AppIconSync() {
  useAppIconSync();
  return null;
}

function PresenceSync() {
  usePresenceSync();
  return null;
}

function ThemeSync() {
  useThemeCustomizationSync();
  return null;
}

function OAuthSessionSync() {
  useEffect(() => {
    return window.moodmElectron?.onOAuthCompleted?.((result) => {
      if (result?.ok && result.user) {
        useAuthStore.getState().completeOAuthLogin(result.user);
      }
    });
  }, []);
  return null;
}

function SleepBlockerSync() {
  const status = usePlayerStore((s) => s.status);
  const lastStatusRef = useRef<string | null>(null);
  useEffect(() => {
    if (!window.moodmElectron?.touchbarUpdateState) return;
    if (lastStatusRef.current === null && status === "idle") {
      lastStatusRef.current = status;
      return;
    }
    if (lastStatusRef.current === status) return;
    lastStatusRef.current = status;
    window.moodmElectron.touchbarUpdateState({ status });
  }, [status]);
  return null;
}

function TouchBarSync() {
  useTouchBarSync();
  return null;
}

function PlatformTouchBarSync() {
  const isMac = typeof window !== "undefined" && window.moodmElectron?.platform === "darwin";
  return isMac ? <TouchBarSync /> : <SleepBlockerSync />;
}

function OverlaySettingsSync() {
  useEffect(() => {
    const s = useOverlaySettingsStore.getState();
    window.moodmElectron?.updateOverlaySettings?.({
      enabled: s.enabled,
      position: s.position,
      shortcut: s.shortcut,
      autoShowOnMinimize: s.autoShowOnMinimize,
      alwaysOnTop: s.alwaysOnTop,
      widgetStyle: s.widgetStyle,
      widgetTheme: s.widgetTheme,
    });
  }, []);
  return null;
}

function NovaSync() {
  useNovaSync();
  return null;
}

function FloatingWidget() {
  const [archive, setArchive] = useState(() => {
    const params = new URLSearchParams(window.location.hash.split("?")[1]);
    return (params.get("style") ?? useOverlaySettingsStore.getState().widgetStyle) === "moodm-archive";
  });
  useEffect(() => {
    const unsubscribe = window.moodmElectron?.onOverlaySettingsChanged?.((settings) => {
      if (settings.widgetStyle) setArchive(settings.widgetStyle === "moodm-archive");
    });
    const onStorage = (event: StorageEvent) => {
      if (event.key === "moodm_widget_style_v15") setArchive(event.newValue === "moodm-archive");
    };
    window.addEventListener("storage", onStorage);
    return () => {
      unsubscribe?.();
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return archive ? <MoodmWidget /> : <OverlayPlayer />;
}

export default function App() {
  const isOverlay = window.location.hash.startsWith("#/overlay");

  const isNova = window.location.hash.startsWith("#/nova");
  if (isNova) {
    return (
      <MoodmAppearanceProvider>
      <ThemeProvider
        attribute="data-theme"
        defaultTheme="dark"
        enableSystem={false}
        forcedTheme="dark"
      >
        <NovaWidget />
      </ThemeProvider>
      </MoodmAppearanceProvider>
    );
  }

  if (isOverlay) {
    return (
      <MoodmAppearanceProvider>
      <ThemeProvider
        attribute="data-theme"
        defaultTheme="dark"
        enableSystem={false}
        forcedTheme="dark"
      >
        <FloatingWidget />
      </ThemeProvider>
      </MoodmAppearanceProvider>
    );
  }

  useWindowDrag();

  return (
    <HashRouter>
      <CoverSwRegistrar />
      <MoodmAppearanceProvider>
      <ThemeProvider
        attribute="data-theme"
        defaultTheme="dark"
        enableSystem={true}
        disableTransitionOnChange
      >
        <ThemeSync />
        <AppIconSync />
        <PresenceSync />
        <PlatformTouchBarSync />
        <OAuthSessionSync />
        <OverlaySettingsSync />
        <NovaSync />
        <AppleEmojiProvider>
          <I18nProvider>
            <ToastProvider>
              <RootErrorBoundary>
                <DeeplinkHandler />
                <EnvironmentWarning />
                <ConnectivityWall />
                <AuthLock>
                  <AppRoutes />
                </AuthLock>
                <MeshChallengeOverlay />
              </RootErrorBoundary>
            </ToastProvider>
          </I18nProvider>
        </AppleEmojiProvider>
      </ThemeProvider>
      </MoodmAppearanceProvider>
    </HashRouter>
  );
}
