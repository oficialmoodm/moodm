import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import electron from "vite-plugin-electron/simple";
import path from "path";
import pkg from "./package.json" with { type: "json" };

function devRelaxedCspPlugin() {
  return {
    name: "moodm-dev-csp",
    transformIndexHtml(html: string, ctx: { server?: unknown }) {
      if (!ctx?.server) return html;
      return html.replace(
        "script-src 'self' 'wasm-unsafe-eval';",
        "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval';",
      );
    },
  };
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    react(),
    tailwindcss(),
    devRelaxedCspPlugin(),
    electron({
      main: {
        entry: "electron/main.ts",
      },
      preload: {
        input: "electron/preload.ts",
        vite: {
          build: {
            rollupOptions: {
              output: {
                format: "cjs",
                entryFileNames: "preload.cjs",
              },
            },
          },
        },
      },
    }),
  ],
  clearScreen: false,
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
      "next/navigation": path.resolve(import.meta.dirname, "./src/lib/navigation.tsx"),
      "next/link": path.resolve(import.meta.dirname, "./src/lib/navigation.tsx"),
      "next/image": path.resolve(import.meta.dirname, "./src/components/ui/AppImage.tsx"),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    allowedHosts: true,
    proxy: {
      "/health": {
        target: "https://moodm-accounts.societext.workers.dev",
        changeOrigin: true,
        secure: true,
      },
      "/v1/auth": {
        target: "https://moodm-accounts.societext.workers.dev",
        changeOrigin: true,
        secure: true,
      },
      "/api/auth": {
        target: "https://moodm-accounts.societext.workers.dev",
        changeOrigin: true,
        secure: true,
      },
    },
  },
  preview: {
    port: 5173,
    strictPort: true,
    proxy: {
      "/health": {
        target: "https://moodm-accounts.societext.workers.dev",
        changeOrigin: true,
        secure: true,
      },
      "/v1/auth": {
        target: "https://moodm-accounts.societext.workers.dev",
        changeOrigin: true,
        secure: true,
      },
      "/api/auth": {
        target: "https://moodm-accounts.societext.workers.dev",
        changeOrigin: true,
        secure: true,
      },
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: false,
  },
});
