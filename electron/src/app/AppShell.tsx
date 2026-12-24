import { lazy, Suspense } from "react";
import { HashRouter } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { ToastProvider, AppleEmojiProvider, RootErrorBoundary } from "@/shared/ui";
import { useWindowDrag } from "@/shared/hooks";
import { I18nProvider } from "@/languages";
import { AuthLock, MeshChallengeOverlay } from "@/features/auth";
import { CoverSwRegistrar } from "@/features/covers";
import EnvironmentWarning from "./EnvironmentWarning";
const AppRoutes = lazy(() => import("./routes").then(module => ({ default: module.AppRoutes })));
export default function AppShell() {
  useWindowDrag();

  return (
    <HashRouter>
      <CoverSwRegistrar />
      <ThemeProvider
        attribute="data-theme"
        defaultTheme="system"
        enableSystem={true}
        disableTransitionOnChange
      >
        <AppleEmojiProvider>
          <I18nProvider>
            <ToastProvider>
              <RootErrorBoundary>
                <EnvironmentWarning />

                <AuthLock>
                  <Suspense fallback={<p role="status">Cargando Moodm…</p>}><AppRoutes /></Suspense>
                </AuthLock>
                <MeshChallengeOverlay />
              </RootErrorBoundary>
            </ToastProvider>
          </I18nProvider>
        </AppleEmojiProvider>
      </ThemeProvider>
    </HashRouter>
  );
}
