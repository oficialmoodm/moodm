import Dialog from "@/shared/ui/Dialog";
import Button from "@/shared/ui/Button";
import { LinkLine } from "@mingcute/react";
import { useTranslation } from "@/languages";
import { useUpdaterStore } from "../store/updaterStore";
import { MOODM_WEB_ORIGIN } from "@/shared/api/endpoints";

const font = { fontFamily: "var(--font-inter), sans-serif" } as const;

function sanitizeNotes(raw?: string): string {
  if (!raw) return "";
  return raw
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?(p|div|li|h[1-6])[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export default function UpdateModal() {
  const { t } = useTranslation();
  const status = useUpdaterStore((state) => state.status);
  const isDialogOpen = useUpdaterStore((state) => state.isDialogOpen);
  const updateInfo = useUpdaterStore((state) => state.updateInfo);
  const downloadProgress = useUpdaterStore((state) => state.downloadProgress);
  const skipUpdate = useUpdaterStore((state) => state.skipUpdate);
  const startDownload = useUpdaterStore((state) => state.startDownload);
  const installUpdate = useUpdaterStore((state) => state.installUpdate);

  if (!updateInfo) return null;

  const releaseTag = updateInfo.version.startsWith("v")
    ? updateInfo.version
    : `v${updateInfo.version}`;
  const changelogUrl = `${MOODM_WEB_ORIGIN}/novedades/?version=${releaseTag}`;
  const notesText = sanitizeNotes(updateInfo.releaseNotes);
  const isDownloading = status === "downloading";
  const isDownloaded = status === "downloaded";
  const pct = Math.min(100, Math.max(0, Math.round(downloadProgress?.percent ?? 0)));

  return (
    <Dialog
      open={isDialogOpen}
      onOpenChange={(open) => {
        if (!open) skipUpdate();
      }}
      maxWidth={400}
    >
      <div className="flex flex-col gap-[14px] px-[20px] pb-[20px]">
        <div className="flex flex-col gap-[6px]">
          <div className="flex items-center justify-between gap-2">
            <h3
              className="text-text-primary text-[16px] font-[600] tracking-[-0.01em] m-0"
              style={font}
            >
              {t("updater.modal_title") || "Nueva actualización disponible"}
            </h3>
            <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
              {releaseTag}
            </span>
          </div>

          <p
            className="text-text-secondary text-[13px] leading-relaxed m-0 font-[400]"
            style={font}
          >
            {t("updater.modal_desc", { version: updateInfo.version }) ||
              `Moodm ${releaseTag} ya está disponible. Descárgalo e instálalo directamente desde aquí sin salir de la aplicación.`}
          </p>

          {notesText ? (
            <div className="mt-1 max-h-[120px] overflow-y-auto rounded-xl border border-border-primary/60 bg-border-alpha-14 px-3 py-2 text-[12px] leading-relaxed text-text-secondary whitespace-pre-line">
              {notesText}
            </div>
          ) : null}

          {isDownloading && (
            <div className="mt-1.5 flex flex-col gap-1">
              <div className="h-2 w-full overflow-hidden rounded-full bg-border-alpha-14">
                <div
                  className="h-full rounded-full bg-emerald-400 transition-all duration-150"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <span className="text-[11px] text-text-tertiary">
                Descargando actualización en Moodm… {pct}%
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-[8px] w-full pt-[2px]">
          <Button
            variant="secondary"
            onClick={skipUpdate}
            className="flex-1 !h-[36px] !text-[13px]"
          >
            {t("updater.skip_button") || "Más tarde"}
          </Button>
          {isDownloaded ? (
            <Button
              variant="primary"
              onClick={() => void installUpdate()}
              className="flex-1 !h-[36px] !text-[13px]"
            >
              Reiniciar e instalar
            </Button>
          ) : (
            <Button
              variant="primary"
              disabled={isDownloading}
              onClick={() => void startDownload()}
              className="flex-1 !h-[36px] !text-[13px]"
            >
              {isDownloading ? `Descargando ${pct}%` : "Actualizar aquí"}
            </Button>
          )}
        </div>

        <div className="flex justify-center">
          <a
            href={changelogUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              e.preventDefault();
              window.open(changelogUrl, "_blank", "noopener,noreferrer");
            }}
            className="inline-flex items-center gap-[4px] text-[11.5px] text-text-tertiary hover:text-text-primary transition-colors cursor-pointer"
          >
            <span>{t("updater.view_changelog") || "Ver novedades completas"}</span>
            <LinkLine size={11} className="inline shrink-0 opacity-80" />
          </a>
        </div>
      </div>
    </Dialog>
  );
}
