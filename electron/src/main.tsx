import React from "react";
import ReactDOM from "react-dom/client";
import App from "./app/App";
import RootErrorBoundary from "@/shared/ui/RootErrorBoundary";
import { initGlobalErrorHandlers } from "@/shared/utils/globalErrorHandlers";
import {
  applyAppearanceToDocument,
  loadAppearanceSettings,
} from "./themes/theme-storage";
import { installBrowserBridge } from "./shared/api/browserBridge";
import { installBackgroundPerformanceGuard } from "./shared/utils/backgroundPerformanceGuard";
import "./themes/pixel/pixel.css";

// Install browser fallback bridge when running on localhost / web browser
installBrowserBridge();
// Pause continuous RAF loops and CSS animations when minimized or hidden to tray
installBackgroundPerformanceGuard();
// Keep local error handling without starting unrelated services.
initGlobalErrorHandlers();
// Apply saved Moodm theme/Pixel Edition settings before mount to avoid startup flicker.
applyAppearanceToDocument(loadAppearanceSettings());

const rootElement = document.getElementById("root");

if (rootElement) {
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <RootErrorBoundary>
        <App />
      </RootErrorBoundary>
    </React.StrictMode>,
  );
}
