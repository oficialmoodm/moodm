import { useEffect, useRef, useState } from "react";
import Button from "@/shared/ui/Button";
import TextInput from "@/shared/ui/TextInput";
import { useCustomTracksStore } from "../store/customTracksStore";
import { api } from "@/shared/api/api";
import { playerEngine, usePlayerStore } from "@/features/player";
import { showToast } from "@/shared/ui/Toast";
import { fetchLyricsUnified } from "@/features/lyrics/lyricsService";
import type { Track } from "@/shared/types";
import type { ApiTrack } from "@/shared/contracts";
import {
  Link2Line,
  FolderOpenLine,
  SparklesLine,
  PicLine,
  FileLine,
  PlayFill,
  CheckLine,
  CloseLine,
} from "@mingcute/react";

export default function ImportTrackModal() {
  const modalOpen = useCustomTracksStore((s) => s.modalOpen);
  const editingTrack = useCustomTracksStore((s) => s.editingTrack);
  const overrides = useCustomTracksStore((s) => s.overrides);
  const closeModal = useCustomTracksStore((s) => s.closeModal);
  const addOrUpdateCustomTrack = useCustomTracksStore(
    (s) => s.addOrUpdateCustomTrack,
  );
  const setTrackOverride = useCustomTracksStore((s) => s.setTrackOverride);

  const [sourceTab, setSourceTab] = useState<"link" | "file" | "override">(
    "link",
  );
  const [linkInput, setLinkInput] = useState("");
  const [localFilePath, setLocalFilePath] = useState("");
  const [localFileUrl, setLocalFileUrl] = useState("");

  const [detectedTrackId, setDetectedTrackId] = useState("");
  const [title, setTitle] = useState("");
  const [artists, setArtists] = useState("");
  const [durationMs, setDurationMs] = useState(210000);
  const [originalCoverUrl, setOriginalCoverUrl] = useState("");
  const [customCoverUrl, setCustomCoverUrl] = useState("");
  const [useManualCover, setUseManualCover] = useState(false);

  const [lyricsText, setLyricsText] = useState("");
  const [detecting, setDetecting] = useState(false);
  const [detectingLyrics, setDetectingLyrics] = useState(false);

  const coverFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!modalOpen) return;
    if (editingTrack) {
      const ov = overrides[editingTrack.id];
      setSourceTab("override");
      setDetectedTrackId(editingTrack.id);
      setTitle(ov?.title || editingTrack.title || "");
      setArtists(ov?.artists || editingTrack.artists || "");
      setDurationMs(editingTrack.durationMs || 210000);
      setOriginalCoverUrl(editingTrack.coverUrl || "");
      setCustomCoverUrl(ov?.coverUrl || editingTrack.coverUrl || "");
      setUseManualCover(
        Boolean(ov?.coverUrl && ov.coverUrl !== editingTrack.coverUrl),
      );
      setLyricsText(ov?.lyricsText || editingTrack.lyricsText || "");
      setLinkInput(editingTrack.sourceUrl || "");
      setLocalFilePath(editingTrack.localPath || "");
      setLocalFileUrl(editingTrack.sourceUrl || "");
    } else {
      setSourceTab("link");
      setLinkInput("");
      setLocalFilePath("");
      setLocalFileUrl("");
      setDetectedTrackId("");
      setTitle("");
      setArtists("");
      setDurationMs(210000);
      setOriginalCoverUrl("");
      setCustomCoverUrl("");
      setUseManualCover(false);
      setLyricsText("");
    }
  }, [modalOpen, editingTrack, overrides]);

  const autoDetectLyrics = async (
    songTitle: string,
    songArtist: string,
    durMs: number,
  ) => {
    if (!songTitle.trim()) return;
    setDetectingLyrics(true);
    try {
      const safeDurationMs =
        typeof durMs === "number" && Number.isFinite(durMs) && durMs > 0
          ? Math.round(durMs)
          : 0;

      const entry = await fetchLyricsUnified({
        title: songTitle,
        artist: songArtist,
        durationMs: safeDurationMs,
        publishToStore: false,
      }).catch(() => null);
      const foundLyrics = (entry?.syncedLyrics || entry?.plainLyrics || "").trim();

      if (foundLyrics) {
        setLyricsText(foundLyrics);
        showToast("Letra sincronizada detectada automáticamente", "info");
      } else {
        showToast(
          "No se encontró letra automática; puedes pegarla manualmente",
          "info",
        );
      }
    } catch {
      showToast("Error al detectar letra automática", "error");
    } finally {
      setDetectingLyrics(false);
    }
  };

  const handleDetectFromLink = async () => {
    const raw = linkInput.trim();
    if (!raw) return;
    setDetecting(true);
    try {
      const isDirectAudio = /\.(mp3|flac|m4a|aac|wav|ogg|opus|webm)(\?.*)?$/i.test(
        raw,
      );
      if (isDirectAudio) {
        const fileName = decodeURIComponent(
          raw.split("/").pop()?.split("?")[0] || "Canción",
        ).replace(/\.[^.]+$/, "");
        const parts = fileName.split(" - ");
        const guessedArtist =
          parts.length > 1 ? parts[0].trim() : "Artista";
        const guessedTitle =
          parts.length > 1
            ? parts.slice(1).join(" - ").trim()
            : fileName.trim();
        setTitle(guessedTitle);
        setArtists(guessedArtist);
        setLocalFileUrl(raw);

        const searchRes = await api.search(
          `${guessedTitle} ${guessedArtist}`,
          "track",
        ).catch(() => null);
        const bestMatch = searchRes?.items?.find(
          (i): i is ApiTrack & { type: "track" } => i.type === "track",
        );
        if (bestMatch) {
          const cover = bestMatch.cover?.url || "";
          setOriginalCoverUrl(cover);
          if (!useManualCover) setCustomCoverUrl(cover);
          setDurationMs(bestMatch.durationMs || 210000);
        }
        await autoDetectLyrics(guessedTitle, guessedArtist, 210000);
      } else {
        const searchRes = await api.search(raw, "track");
        const best = searchRes.items.find(
          (i): i is ApiTrack & { type: "track" } => i.type === "track",
        );
        if (best) {
          const artistName =
            best.artists?.map((a) => a.name).join(", ") || "Artista";
          const cover = best.cover?.url || "";
          const durMs = best.durationMs || 210000;
          setDetectedTrackId(best.id);
          setTitle(best.title);
          setArtists(artistName);
          setDurationMs(durMs);
          setOriginalCoverUrl(cover);
          if (!useManualCover) setCustomCoverUrl(cover);
          await autoDetectLyrics(best.title, artistName, durMs);
        } else {
          showToast(
            "No se encontraron coincidencias para el enlace",
            "info",
          );
        }
      }
    } catch {
      showToast("No se pudo analizar el enlace automáticamente", "error");
    } finally {
      setDetecting(false);
    }
  };

  const handlePickLocalFile = async () => {
    try {
      const picked = await window.moodmElectron?.pickMediaFiles();
      if (!picked || picked.length === 0) return;
      const first = picked[0];
      setLocalFilePath(first.path);
      setLocalFileUrl(first.url);

      const parts = first.name.split(" - ");
      const guessedArtist =
        parts.length > 1 ? parts[0].trim() : "Artista Local";
      const guessedTitle =
        parts.length > 1
          ? parts.slice(1).join(" - ").trim()
          : first.name.trim();
      setTitle(guessedTitle);
      setArtists(guessedArtist);
      setDetecting(true);

      let cover = "";
      if (window.moodmElectron?.moodmArtwork) {
        const embedded = await window.moodmElectron
          .moodmArtwork(first.path)
          .catch(() => null);
        if (embedded) cover = embedded;
      }
      if (!cover) {
        const searchRes = await api.search(
          `${guessedTitle} ${guessedArtist}`,
          "track",
        ).catch(() => null);
        const best = searchRes?.items?.find(
          (i): i is ApiTrack & { type: "track" } => i.type === "track",
        );
        if (best?.cover?.url) {
          cover = best.cover.url;
          if (best.durationMs) {
            setDurationMs(best.durationMs);
          }
        }
      }
      if (cover) {
        setOriginalCoverUrl(cover);
        if (!useManualCover) setCustomCoverUrl(cover);
      }
      await autoDetectLyrics(guessedTitle, guessedArtist, durationMs);
    } finally {
      setDetecting(false);
    }
  };

  const handlePickManualCoverImage = (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setCustomCoverUrl(reader.result);
        setUseManualCover(true);
      }
    };
    reader.readAsDataURL(file);
  };

  const effectiveCoverUrl = useManualCover
    ? customCoverUrl.trim() || originalCoverUrl
    : originalCoverUrl || customCoverUrl.trim();

  const handleSave = (playImmediately: boolean) => {
    const cleanTitle = title.trim() || "Canción personalizada";
    const cleanArtists = artists.trim() || "Artista";
    const finalCover =
      effectiveCoverUrl || "";

    if (editingTrack) {
      setTrackOverride(editingTrack.id, {
        title: cleanTitle,
        artists: cleanArtists,
        coverUrl: finalCover,
        lyricsText: lyricsText.trim() || undefined,
      });

      const playerStore = usePlayerStore.getState();
      if (playerStore.currentTrack?.id === editingTrack.id) {
        const updatedCurrent: Track = {
          ...playerStore.currentTrack,
          title: cleanTitle,
          artists: cleanArtists,
          coverUrl: finalCover,
          lyricsText: lyricsText.trim() || undefined,
        };
        playerStore.setCurrentTrack(updatedCurrent, playerStore.currentIndex);
        playerEngine.refreshCurrentTrackLyrics();
      }
      showToast("Portada y letra actualizadas", "info");
      closeModal();
      return;
    }

    const isDirectUrl =
      localFileUrl ||
      (/\.(mp3|flac|m4a|aac|wav|ogg|opus|webm)(\?.*)?$/i.test(linkInput.trim())
        ? linkInput.trim()
        : "");

    const trackId =
      detectedTrackId ||
      `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

    const newTrack: Track = {
      id: trackId,
      title: cleanTitle,
      artists: cleanArtists,
      durationMs: durationMs || 210000,
      playCount: 0,
      coverUrl: finalCover,
      sourceUrl: isDirectUrl || undefined,
      localPath: localFilePath || undefined,
      lyricsText: lyricsText.trim() || undefined,
    };

    addOrUpdateCustomTrack(newTrack, {
      trackId,
      title: cleanTitle,
      artists: cleanArtists,
      coverUrl: finalCover,
      lyricsText: lyricsText.trim() || undefined,
    });

    showToast(`"${cleanTitle}" añadida con portada y letra`, "info");
    closeModal();

    if (playImmediately) {
      const store = usePlayerStore.getState();
      void playerEngine.playTrack(newTrack, [newTrack, ...store.queue]);
    }
  };

  if (!modalOpen) return null;

  return (
    <div
      data-dialog-backdrop
      onClick={closeModal}
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/65 backdrop-blur-md p-4"
    >
      <div
        data-dialog-container
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[640px] rounded-2xl border border-border-primary bg-bg-panel p-6 shadow-2xl flex flex-col gap-4 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between border-b border-border-primary pb-3">
          <h3 className="m-0 text-[18px] font-[700] text-text-primary">
            {editingTrack
              ? "Editar Portada y Letra de la Canción"
              : "Importar Canción por Link o Archivo"}
          </h3>
          <button
            type="button"
            onClick={closeModal}
            className="h-8 w-8 rounded-full bg-transparent border-0 text-text-secondary hover:text-text-primary flex items-center justify-center cursor-pointer"
          >
            <CloseLine size={20} />
          </button>
        </div>

        {!editingTrack && (
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-border-primary bg-bg-elevated p-1">
            <button
              type="button"
              onClick={() => setSourceTab("link")}
              className={`flex h-9 cursor-pointer items-center justify-center gap-2 rounded-lg border-none text-[12.5px] font-[600] transition-all ${
                sourceTab === "link"
                  ? "bg-bg-primary text-text-primary shadow-sm"
                  : "bg-transparent text-text-secondary hover:text-text-primary"
              }`}
            >
              <Link2Line className="h-4 w-4" />
              <span>Usar Link / URL</span>
            </button>
            <button
              type="button"
              onClick={() => setSourceTab("file")}
              className={`flex h-9 cursor-pointer items-center justify-center gap-2 rounded-lg border-none text-[12.5px] font-[600] transition-all ${
                sourceTab === "file"
                  ? "bg-bg-primary text-text-primary shadow-sm"
                  : "bg-transparent text-text-secondary hover:text-text-primary"
              }`}
            >
              <FolderOpenLine className="h-4 w-4" />
              <span>Usar Archivo de Audio</span>
            </button>
          </div>
        )}

        {/* Source Input Section */}
        {!editingTrack && sourceTab === "link" && (
          <div className="flex flex-col gap-2 rounded-xl border border-border-primary bg-bg-elevated/60 p-3.5">
            <label className="text-[12px] font-[600] text-text-secondary">
              Pega un link (YouTube Music, YouTube, stream directo MP3/FLAC o nombre de canción)
            </label>
            <div className="flex items-center gap-2">
              <TextInput
                type="text"
                placeholder="https://music.youtube.com/watch?v=... o link de audio directo"
                value={linkInput}
                onChange={(e) => setLinkInput(e.target.value)}
                className="flex-1"
              />
              <Button
                type="button"
                variant="primary"
                size="default"
                disabled={detecting}
                onClick={handleDetectFromLink}
              >
                <SparklesLine className="mr-1.5 h-4 w-4" />
                {detecting ? "Detectando..." : "Detectar"}
              </Button>
            </div>
          </div>
        )}

        {!editingTrack && sourceTab === "file" && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border-primary bg-bg-elevated/60 p-3.5">
            <div className="min-w-0 flex-1">
              <div className="text-[12.5px] font-[600] text-text-primary">
                {localFilePath
                  ? localFilePath.split(/[\\/]/).pop()
                  : "Selecciona un archivo MP3, FLAC, M4A, WAV u OGG"}
              </div>
              <div className="truncate text-[11.5px] text-text-secondary">
                {localFilePath ||
                  "Se detectará automáticamente la portada original y la letra sincronizada."}
              </div>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="default"
              disabled={detecting}
              onClick={handlePickLocalFile}
            >
              <FolderOpenLine className="mr-1.5 h-4 w-4" />
              {detecting ? "Detectando..." : "Elegir archivo"}
            </Button>
          </div>
        )}

        {/* Metadata & Cover Art Control */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[150px_1fr]">
          <div className="flex flex-col items-center gap-2">
            <div className="relative h-[140px] w-[140px] overflow-hidden rounded-xl border border-border-primary bg-bg-elevated shadow-md">
              {effectiveCoverUrl ? (
                <img
                  key={effectiveCoverUrl}
                  src={effectiveCoverUrl}
                  alt={title || "Portada"}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-text-tertiary">
                  <PicLine className="h-7 w-7" />
                  <span className="text-[11px]">Sin portada</span>
                </div>
              )}
            </div>
            <div className="flex w-full gap-1">
              <button
                type="button"
                onClick={() => setUseManualCover(false)}
                className={`flex-1 cursor-pointer rounded-md border px-2 py-1 text-[10.5px] font-[600] transition-colors ${
                  !useManualCover
                    ? "border-emerald-400/40 bg-emerald-500/20 text-emerald-300"
                    : "border-border-primary bg-bg-elevated text-text-secondary"
                }`}
              >
                Original
              </button>
              <button
                type="button"
                onClick={() => setUseManualCover(true)}
                className={`flex-1 cursor-pointer rounded-md border px-2 py-1 text-[10.5px] font-[600] transition-colors ${
                  useManualCover
                    ? "border-emerald-400/40 bg-emerald-500/20 text-emerald-300"
                    : "border-border-primary bg-bg-elevated text-text-secondary"
                }`}
              >
                Manual
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-2.5">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[11.5px] font-[500] text-text-secondary">
                  Título de la canción
                </label>
                <TextInput
                  type="text"
                  placeholder="Ej. Nights"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11.5px] font-[500] text-text-secondary">
                  Artista
                </label>
                <TextInput
                  type="text"
                  placeholder="Ej. Frank Ocean"
                  value={artists}
                  onChange={(e) => setArtists(e.target.value)}
                />
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-[11.5px] font-[500] text-text-secondary">
                  Portada (
                  {useManualCover
                    ? "Personalizada Manual"
                    : "Portada Original Detectada"}
                  )
                </label>
                <button
                  type="button"
                  onClick={() => coverFileInputRef.current?.click()}
                  className="cursor-pointer border-none bg-transparent p-0 text-[11px] font-[600] text-emerald-400 hover:underline"
                >
                  Subir imagen local...
                </button>
                <input
                  ref={coverFileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handlePickManualCoverImage}
                />
              </div>
              <TextInput
                type="text"
                placeholder="URL de portada (o usa el botón para subir imagen)"
                value={useManualCover ? customCoverUrl : originalCoverUrl}
                onChange={(e) => {
                  setUseManualCover(true);
                  setCustomCoverUrl(e.target.value);
                }}
              />
            </div>
          </div>
        </div>

        {/* Lyrics Auto-Detection & Manual Override Section */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-[12px] font-[600] text-text-primary">
              <FileLine className="h-4 w-4 text-emerald-400" />
              <span>
                Letra de la canción (Soporta sincronización [mm:ss.xx] LRC o texto manual)
              </span>
            </label>
            <button
              type="button"
              disabled={detectingLyrics || !title.trim()}
              onClick={() => autoDetectLyrics(title, artists, durationMs)}
              className="flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-[600] text-emerald-300 transition-colors hover:bg-emerald-500/25 disabled:opacity-50"
            >
              <SparklesLine className="h-3.5 w-3.5" />
              <span>
                {detectingLyrics ? "Detectando..." : "Detectar letra automática"}
              </span>
            </button>
          </div>
          <textarea
            rows={5}
            placeholder="[00:12.40] Pega o edita aquí la letra sincronizada (.lrc) o texto normal..."
            value={lyricsText}
            onChange={(e) => setLyricsText(e.target.value)}
            className="w-full resize-y rounded-xl border border-border-primary bg-bg-elevated p-3 font-mono text-[12px] leading-relaxed text-text-primary outline-none focus:border-white/30"
          />
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-2 border-t border-border-primary pt-3">
          <Button
            type="button"
            variant="secondary"
            size="default"
            onClick={closeModal}
          >
            Cancelar
          </Button>
          {editingTrack ? (
            <Button
              type="button"
              variant="primary"
              size="default"
              onClick={() => handleSave(false)}
            >
              <CheckLine className="mr-1.5 h-4 w-4" />
              Guardar Cambios
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="secondary"
                size="default"
                onClick={() => handleSave(false)}
              >
                Guardar en Biblioteca
              </Button>
              <Button
                type="button"
                variant="primary"
                size="default"
                onClick={() => handleSave(true)}
              >
                <PlayFill className="mr-1.5 h-4 w-4" />
                Importar y Reproducir
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
