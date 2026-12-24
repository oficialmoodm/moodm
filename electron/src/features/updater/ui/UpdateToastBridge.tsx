import { useEffect } from "react";
import { useToast } from "@/shared/ui";
import { useTranslation } from "@/languages";
import { MOODM_TELEGRAM_GROUP_URL, useNotificationsStore } from "@/features/moodm/notificationsStore";
import { useUpdaterStore } from "../store/updaterStore";

export default function UpdateToastBridge() {
  const { toast, dismiss } = useToast();
  const { t } = useTranslation();

  const status = useUpdaterStore((state) => state.status);
  const updateInfo = useUpdaterStore((state) => state.updateInfo);
  const isDialogOpen = useUpdaterStore((state) => state.isDialogOpen);
  const dismissedVersion = useUpdaterStore((state) => state.dismissedVersion);
  const downloadProgress = useUpdaterStore((state) => state.downloadProgress);
  const error = useUpdaterStore((state) => state.error);
  const startDownload = useUpdaterStore((state) => state.startDownload);
  const installUpdate = useUpdaterStore((state) => state.installUpdate);
  const reset = useUpdaterStore((state) => state.reset);
  const initUpdaterListeners = useUpdaterStore((state) => state.initUpdaterListeners);

  // initialize ipc listeners from electron main process
  useEffect(() => {
    const cleanup = initUpdaterListeners();
    return cleanup;
  }, [initUpdaterListeners]);

  // Automatic in-app update check shortly after startup and every 4 hours
  useEffect(() => {
    const check = () => {
      const store = useUpdaterStore.getState();
      if (store.status === "idle" || store.status === "error") {
        void store.checkForUpdates();
      }
    };
    const startupTimer = setTimeout(check, 4000);
    const interval = setInterval(check, 4 * 60 * 60 * 1000);
    return () => {
      clearTimeout(startupTimer);
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    const TOAST_ID = "app-update-card";

    if (status === "available" && updateInfo && !isDialogOpen && dismissedVersion !== updateInfo.version) {
      const ntfKey = `notified-update-${updateInfo.version}`;
      try {
        if (!sessionStorage.getItem(ntfKey)) {
          sessionStorage.setItem(ntfKey, "1");
          useNotificationsStore.getState().pushNotification({
            kind: "update",
            title: `Moodm v${updateInfo.version} disponible`,
            body: updateInfo.releaseNotes || "Hay una nueva actualización lista para instalar desde Moodm.",
            actionRoute: "/settings",
            actionUrl: MOODM_TELEGRAM_GROUP_URL,
            versionTag: `v${updateInfo.version}`,
          });
        }
      } catch {}
      toast(`Moodm v${updateInfo.version} disponible`, "info", {
        id: TOAST_ID,
        description: "Actualiza directamente sin salir de Moodm.",
        duration: 15000,
        action: {
          label: "Actualizar aquí",
          onClick: () => {
            void startDownload();
          },
        },
      });
      return;
    }

    if (status === "downloading") {
      const version = updateInfo?.version ? `v${updateInfo.version}` : "";
      let desc = version || "Descargando paquete...";
      if (downloadProgress && downloadProgress.total > 0) {
        const currentMb = (downloadProgress.transferred / (1024 * 1024)).toFixed(1);
        const totalMb = (downloadProgress.total / (1024 * 1024)).toFixed(1);
        desc = `${version ? `${version} · ` : ""}${downloadProgress.percent}% (${currentMb} / ${totalMb} MB)`;
      }

      toast(t("updater.downloading_title") || "Descargando actualización en Moodm…", "loader", {
        id: TOAST_ID,
        description: desc,
        duration: 999999,
        onDismiss: reset,
      });
      return;
    }

    if (status === "downloaded") {
      toast(t("updater.downloaded_title") || "Actualización lista", "checkmark", {
        id: TOAST_ID,
        description:
          t("updater.downloaded_desc", { version: updateInfo?.version || "" }) ||
          `Moodm v${updateInfo?.version || ""} se descargó correctamente.`,
        duration: 999999,
        action: {
          label: t("updater.install_button") || "Instalar y reiniciar",
          onClick: () => {
            void installUpdate();
          },
        },
        onDismiss: reset,
      });
      return;
    }

    if (status === "error" && error) {
      toast(t("updater.error_title") || "No se pudo actualizar", "error", {
        id: TOAST_ID,
        description: error,
        duration: 6000,
        onDismiss: reset,
      });
      return;
    }

    if (status === "idle" || status === "checking") {
      dismiss(TOAST_ID);
    }
  }, [
    status,
    updateInfo,
    isDialogOpen,
    dismissedVersion,
    downloadProgress,
    error,
    toast,
    dismiss,
    t,
    startDownload,
    installUpdate,
    reset,
  ]);

  return null;
}
