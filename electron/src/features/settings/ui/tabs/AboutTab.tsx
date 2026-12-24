import { useState, useEffect, useMemo } from "react";
import { FaTelegramPlane, FaGithub, FaGlobe } from "react-icons/fa";
import { Refresh1Line } from "@mingcute/react";
import { QuestionCircle } from "@solar-icons/react";
import Button from "@/shared/ui/Button";
import { useToast } from "@/shared/ui";
import { useTranslation, getTranslationsForAllLocales } from "@/languages";
import { APP_CODENAME, APP_VERSION } from "@/shared/config/version";
import { MOODM_WEB_ORIGIN } from "@/shared/api/endpoints";
import logo from "@/assets/logo.svg";
import spotifyLogo from "@/assets/branding/logo-spotify.svg";
import discordLogo from "@/assets/branding/logo-discord.svg";
import telegramLogo from "@/assets/branding/logo-telegram.svg";
import auroraLogo from "@/assets/branding/logo-aurora.svg";
import sunsetLogo from "@/assets/branding/logo-sunset.svg";
import midnightLogo from "@/assets/branding/logo-midnight.svg";
import forestLogo from "@/assets/branding/logo-forest.svg";
import berryLogo from "@/assets/branding/logo-berry.svg";
import carbonLogo from "@/assets/branding/logo-carbon.svg";
import pixelLogo from "@/assets/branding/logo-pixel.svg";
import scanlinesLogo from "@/assets/branding/logo-scanlines.svg";
import vhsLogo from "@/assets/branding/logo-vhs.svg";
import { usePlayerStore, type AccentVariant } from "@/features/player";
import { useUpdaterStore } from "@/features/updater";

const brandingLogos: Record<Exclude<AccentVariant, "default">, string> = {
  spotify: spotifyLogo,
  discord: discordLogo,
  telegram: telegramLogo,
  aurora: auroraLogo,
  sunset: sunsetLogo,
  midnight: midnightLogo,
  forest: forestLogo,
  berry: berryLogo,
  carbon: carbonLogo,
  pixel: pixelLogo,
  scanlines: scanlinesLogo,
  vhs: vhsLogo,
};

const font = { fontFamily: "var(--font-inter), sans-serif" } as const;

export function AboutTab({ searchQuery }: { searchQuery?: string }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const accentVariant = usePlayerStore((state) => state.accentVariant);

  const [appVersion, setAppVersion] = useState(APP_VERSION);
  const [bundleInfo, setBundleInfo] = useState<{
    bundleVersion: string;
    isOta: boolean;
    sha256: string | null;
  } | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [lastCheckedTime, setLastCheckedTime] = useState<string | null>(null);
  const updaterStatus = useUpdaterStore((state) => state.status);
  const updateInfo = useUpdaterStore((state) => state.updateInfo);
  const downloadProgress = useUpdaterStore((state) => state.downloadProgress);
  const updaterError = useUpdaterStore((state) => state.error);
  const startDownload = useUpdaterStore((state) => state.startDownload);
  const installUpdate = useUpdaterStore((state) => state.installUpdate);

  useEffect(() => {
    // dynamically query electron runtime version & bundle status
    if (window.moodmElectron) {
      window.moodmElectron
        .getAppVersion?.()
        ?.then((ver) => {
          if (typeof ver === "string" && ver.trim().length > 0) {
            setAppVersion(ver.trim());
          }
        })
        .catch(() => {});

      window.moodmElectron
        .bundleGetStatus?.()
        ?.then((status) => {
          if (
            status &&
            typeof status === "object" &&
            typeof status.bundleVersion === "string" &&
            status.bundleVersion.trim().length > 0
          ) {
            setBundleInfo({
              bundleVersion: status.bundleVersion.trim(),
              isOta: Boolean(status.isOta),
              sha256: typeof status.sha256 === "string" ? status.sha256 : null,
            });
          }
        })
        .catch(() => {});
    }
  }, []);

  const openUrl = (url: string) => {
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleCheckUpdates = async () => {
    if (checkingUpdate) return;
    if (!window.moodmElectron?.isElectron) {
      toast(`Moodm Web v${appVersion} · Las actualizaciones OTA se aplican en la app de escritorio.`, "info");
      const now = new Date();
      setLastCheckedTime(now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
      return;
    }
    setCheckingUpdate(true);
    try {
      await useUpdaterStore.getState().checkForUpdates();
      const status = useUpdaterStore.getState().status;
      const info = useUpdaterStore.getState().updateInfo;
      const err = useUpdaterStore.getState().error;
      if (status === "available" && info) {
        useUpdaterStore.getState().openDialog();
      } else if (status === "error" && err) {
        toast(err, "error");
      } else {
        toast(t("settings.about.latest_version_toast", { version: appVersion }), "info");
      }
    } catch {
      toast(t("settings.about.latest_version_toast", { version: appVersion }), "info");
    } finally {
      setCheckingUpdate(false);
      const now = new Date();
      const timeStr = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      setLastCheckedTime(timeStr);
    }
  };

  // search query filter matching
  const isMatch = useMemo(() => {
    if (!searchQuery?.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    const searchableKeys = [
      "settings.about.moodm",
      "settings.about.tagline",
      "settings.about.updates_title",
      "settings.about.build_info",
    ];
    return searchableKeys.some((k) =>
      getTranslationsForAllLocales(k).some((txt) => txt.toLowerCase().includes(q)),
    );
  }, [searchQuery]);

  if (!isMatch) return null;

  const downloadPct = Math.min(100, Math.max(0, Math.round(downloadProgress?.percent ?? 0)));
  const downloadedMb =
    downloadProgress && downloadProgress.total > 0
      ? `${(downloadProgress.transferred / (1024 * 1024)).toFixed(1)} / ${(downloadProgress.total / (1024 * 1024)).toFixed(1)} MB`
      : null;

  return (
    <div className="flex w-full flex-col items-center justify-center py-[24px]">
      {/* ── Unified Centered About Card ── */}
      <div className="relative w-full max-w-[440px] overflow-hidden rounded-2xl bg-border-alpha-14 p-[24px] flex flex-col items-center text-center border border-border-primary/40 shadow-sm">
        {/* Logo */}
        <div className="bg-bg-elevated flex h-[74px] w-[74px] shrink-0 items-center justify-center rounded-2xl border border-border-primary/50 shadow-inner mb-[14px] overflow-hidden p-1">
          <img
            src={accentVariant === "default" ? "./icon.png" : brandingLogos[accentVariant]}
            alt="Icono oficial de Moodm"
            width={64}
            height={64}
            className={
              accentVariant === "default"
                ? "h-full w-full rounded-xl object-cover"
                : "h-[44px] w-[44px] " +
                  (accentVariant === "carbon" ||
                  accentVariant === "pixel" ||
                  accentVariant === "scanlines"
                    ? "theme-logo invert dark:invert-0"
                    : "")
            }
            draggable={false}
          />
        </div>

        {/* Title & Version badge */}
        <div className="flex items-center gap-[8px] mb-[6px]">
          <h2
            className="text-text-primary text-[20px] font-[600] tracking-[-0.01em] leading-none m-0"
            style={font}
          >
            {t("settings.about.moodm")}
          </h2>
          <div
            className="inline-flex items-center gap-[5px] h-[22px] rounded-full bg-border-alpha-14 px-[9px] border border-border-primary/40 text-[11.5px] font-[500] text-text-secondary leading-none select-none"
            style={font}
          >
            <span>v{bundleInfo?.bundleVersion || appVersion} {APP_CODENAME}</span>
          </div>
        </div>

        {/* Core & bundle info subtitle */}
        <span
          className="text-text-tertiary text-[12px] mb-[18px] select-none"
          style={font}
        >
          {bundleInfo?.isOta
            ? `Client ${bundleInfo.bundleVersion} ${APP_CODENAME}${bundleInfo.sha256 ? ` (${bundleInfo.sha256.slice(0, 7)})` : ""} · Core ${appVersion}`
            : `Client ${appVersion} ${APP_CODENAME} (native)`}
          {lastCheckedTime ? ` · ${lastCheckedTime}` : ""}
        </span>

        {/* Direct In-App Update Panel */}
        {updaterStatus === "available" && updateInfo ? (
          <div className="w-full rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-3.5 mb-[18px] text-left">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-[12.5px] font-semibold text-emerald-300">
                Nueva versión v{updateInfo.version} lista
              </span>
              <span className="text-[10.5px] text-emerald-200/80">En la app</span>
            </div>
            <p className="text-[11.5px] text-text-secondary m-0 mb-2.5 leading-relaxed">
              Se descarga e instala directamente dentro de Moodm sin abrir el navegador.
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="primary"
                size="sm"
                onClick={() => void startDownload()}
                className="flex-1 !h-[30px] !text-[12px] !rounded-lg"
              >
                Descargar e instalar aquí
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleCheckUpdates}
                disabled={checkingUpdate}
                className="!h-[30px] !px-2.5 !text-[11.5px] !rounded-lg"
              >
                Revisar
              </Button>
            </div>
          </div>
        ) : updaterStatus === "downloading" ? (
          <div className="w-full rounded-xl border border-border-primary/60 bg-bg-elevated/80 p-3.5 mb-[18px] text-left">
            <div className="flex items-center justify-between text-[12px] font-medium text-text-primary mb-1.5">
              <span>Descargando v{updateInfo?.version || "nueva"}…</span>
              <span className="font-mono">{downloadPct}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-border-alpha-14 mb-1.5">
              <div
                className="h-full rounded-full bg-emerald-400 transition-all duration-150"
                style={{ width: `${downloadPct}%` }}
              />
            </div>
            {downloadedMb ? (
              <div className="text-[11px] text-text-tertiary">{downloadedMb}</div>
            ) : null}
          </div>
        ) : updaterStatus === "downloaded" ? (
          <div className="w-full rounded-xl border border-emerald-400/40 bg-emerald-500/12 p-3.5 mb-[18px] text-left">
            <div className="text-[12.5px] font-semibold text-emerald-300 mb-1">
              Moodm v{updateInfo?.version || ""} descargado
            </div>
            <p className="text-[11.5px] text-text-secondary m-0 mb-2.5">
              Tu historial y biblioteca permanecerán intactos al reiniciar.
            </p>
            <Button
              variant="primary"
              size="sm"
              onClick={() => void installUpdate()}
              className="w-full !h-[32px] !text-[12px] !rounded-lg"
            >
              Reiniciar y aplicar actualización
            </Button>
          </div>
        ) : (
          <div className="w-full flex flex-col items-center justify-center gap-2 mb-[20px]">
            <Button
              variant="secondary"
              size="sm"
              onClick={handleCheckUpdates}
              disabled={checkingUpdate || updaterStatus === "checking"}
              className="!h-[32px] !px-[16px] !text-[12.5px] !gap-[7px] !rounded-lg"
            >
              <Refresh1Line
                size={14}
                className={
                  checkingUpdate || updaterStatus === "checking"
                    ? "animate-spin text-text-primary"
                    : "text-text-tertiary"
                }
              />
              {checkingUpdate || updaterStatus === "checking"
                ? t("settings.about.checking_updates")
                : t("settings.about.check_updates")}
            </Button>
            {updaterStatus === "error" && updaterError ? (
              <span className="text-[11px] text-amber-400/90 max-w-[340px]">
                {updaterError}
              </span>
            ) : null}
          </div>
        )}

        {/* Social & Support Links */}
        <div className="flex flex-wrap items-center justify-center gap-[6px] w-full pt-[16px] border-t border-border-primary/30">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => openUrl("https://t.me/moodm_app")}
            className="!h-[28px] !px-[10px] !text-[12px] gap-[6px]"
          >
            <FaTelegramPlane size={13} className="text-[#2AABEE]" />
            {t("settings.about.telegram")}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => openUrl("https://t.me/moodm_app?direct")}
            className="!h-[28px] !px-[10px] !text-[12px] gap-[6px]"
          >
            <QuestionCircle size={14} weight="Bold" className="text-text-tertiary" />
            {t("settings.about.support")}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => openUrl(`${MOODM_WEB_ORIGIN}/funciones/`)}
            className="!h-[28px] !px-[10px] !text-[12px] gap-[6px]"
          >
            <FaGithub size={13} />
            {t("settings.about.github")}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => openUrl(`${MOODM_WEB_ORIGIN}/`)}
            className="!h-[28px] !px-[10px] !text-[12px] gap-[6px]"
          >
            <FaGlobe size={12} className="text-text-tertiary" />
            {t("settings.about.website")}
          </Button>
        </div>
      </div>
    </div>
  );
}
