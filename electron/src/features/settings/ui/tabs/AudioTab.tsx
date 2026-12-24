import { useState, useEffect } from "react";
import { FolderOpenLine, Refresh2Line, SparklesLine } from "@mingcute/react";
import { useToast } from "@/shared/ui";
import Button from "@/shared/ui/Button";
import { useTranslation } from "@/languages";
import { usePlayerStore, playerEngine, type AudioQuality } from "@/features/player";
import { Select, Slider, ToggleSwitch } from "@/shared/ui";
import { useConnectivityStore } from "@/features/connectivity";
import { SettingRow, SettingSection } from "../controls";

const EQ_BANDS = [
  { key: "sub", label: "60 Hz", sub: "Sub-Bass" },
  { key: "bass", label: "230 Hz", sub: "Graves" },
  { key: "mid", label: "910 Hz", sub: "Medios" },
  { key: "presence", label: "3.6 kHz", sub: "Presencia" },
  { key: "treble", label: "14 kHz", sub: "Brillo" },
] as const;

export function AudioTab({ searchQuery }: { searchQuery?: string }) {
  const { t } = useTranslation();
  const [mounted, setMounted] = useState(false);
  const { toast } = useToast();
  const [dumpExported, setDumpExported] = useState(false);

  const audioQuality = usePlayerStore((state) => state.audioQuality);
  const setAudioQuality = usePlayerStore((state) => state.setAudioQuality);
  const playbackRate = usePlayerStore((state) => state.playbackRate);
  const pitchSemitones = usePlayerStore((state) => state.pitchSemitones);
  const isPitchLinked = usePlayerStore((state) => state.isPitchLinked);
  const keepSpeedAcrossTracks = usePlayerStore((state) => state.keepSpeedAcrossTracks);
  const isReverbEnabled = usePlayerStore((state) => state.isReverbEnabled);
  const reverbLevel = usePlayerStore((state) => state.reverbLevel);

  const connRunning = useConnectivityStore((s) => s.running);
  const connChecks = useConnectivityStore((s) => s.checks);
  const connLastRunAt = useConnectivityStore((s) => s.lastRunAt);
  const runAndSaveDump = useConnectivityStore((s) => s.runAndSaveDump);

  const [sub, setSub] = useState(() => Number(localStorage.getItem("moodm.audio.sub") || 0));
  const [bass, setBass] = useState(() => Number(localStorage.getItem("moodm.audio.bass") || 0));
  const [mid, setMid] = useState(() => Number(localStorage.getItem("moodm.audio.mid") || 0));
  const [presence, setPresence] = useState(() => Number(localStorage.getItem("moodm.audio.presence") || 0));
  const [treble, setTreble] = useState(() => Number(localStorage.getItem("moodm.audio.treble") || 0));
  const [tuningHz, setTuningHz] = useState<"440" | "432">(
    () => (localStorage.getItem("moodm.audio.tuning") === "432" ? "432" : "440"),
  );
  const [normalization, setNormalization] = useState(
    () => localStorage.getItem("moodm.audio.normalization") !== "false",
  );
  const [gapless, setGapless] = useState(
    () => localStorage.getItem("moodm.audio.gapless") !== "false",
  );

  useEffect(() => {
    localStorage.setItem("moodm.audio.sub", String(sub));
    localStorage.setItem("moodm.audio.bass", String(bass));
    localStorage.setItem("moodm.audio.mid", String(mid));
    localStorage.setItem("moodm.audio.presence", String(presence));
    localStorage.setItem("moodm.audio.treble", String(treble));
    localStorage.setItem("moodm.audio.tuning", tuningHz);
    localStorage.setItem("moodm.audio.normalization", String(normalization));
    localStorage.setItem("moodm.audio.gapless", String(gapless));
    window.dispatchEvent(
      new CustomEvent("moodm:audio-profile", {
        detail: { sub, bass, mid, presence, treble, tuningHz, normalization, gapless },
      }),
    );
  }, [sub, bass, mid, presence, treble, tuningHz, normalization, gapless]);

  useEffect(() => {
    setMounted(true);
  }, []);

  const quality: Exclude<AudioQuality, "lossless"> =
    audioQuality === "lossless" ? "high" : audioQuality;

  const applySoundTouchPreset = (preset: "normal" | "slowed" | "nightcore" | "432hz" | "vinyl") => {
    if (preset === "normal") {
      setTuningHz("440");
      playerEngine.resetSpeedAndPitch();
      playerEngine.setIsReverbEnabled(false);
    } else if (preset === "slowed") {
      playerEngine.setIsPitchLinked(true);
      playerEngine.setPlaybackRate(0.86);
      playerEngine.setIsReverbEnabled(true);
      playerEngine.setReverbLevel(38);
    } else if (preset === "nightcore") {
      playerEngine.setIsPitchLinked(true);
      playerEngine.setPlaybackRate(1.22);
      playerEngine.setIsReverbEnabled(false);
    } else if (preset === "432hz") {
      setTuningHz("432");
      playerEngine.setIsPitchLinked(false);
      playerEngine.setPlaybackRate(1.0);
      playerEngine.setPitchSemitones(-0.3);
    } else if (preset === "vinyl") {
      playerEngine.setIsPitchLinked(false);
      playerEngine.setPlaybackRate(0.96);
      playerEngine.setPitchSemitones(-1.5);
      playerEngine.setIsReverbEnabled(true);
      playerEngine.setReverbLevel(18);
    }
  };

  const applyEqPreset = (preset: "flat" | "bass" | "vocal" | "warm" | "electronic") => {
    if (preset === "flat") {
      setSub(0); setBass(0); setMid(0); setPresence(0); setTreble(0);
    } else if (preset === "bass") {
      setSub(6); setBass(5); setMid(0); setPresence(1); setTreble(2);
    } else if (preset === "vocal") {
      setSub(-1); setBass(0); setMid(4); setPresence(5); setTreble(2);
    } else if (preset === "warm") {
      setSub(3); setBass(4); setMid(2); setPresence(-1); setTreble(-2);
    } else if (preset === "electronic") {
      setSub(5); setBass(4); setMid(-1); setPresence(3); setTreble(5);
    }
  };

  return (
    <div className="flex flex-col gap-[16px]">
      {/* 1. Calidad de Música y Afinación de Frecuencia Base */}
      <SettingSection label="Calidad de Música y Afinación">
        <SettingRow
          title={t("settings.audio.title") || "Calidad de streaming y motor de audio"}
          description="Selecciona la tasa de bits de decodificación Opus / AAC de alta fidelidad."
          titleKey="settings.audio.title"
          descKey="settings.audio.description"
          searchQuery={searchQuery}
          control={
            mounted ? (
              <Select
                aria-label={t("settings.audio.title")}
                className="w-[210px]"
                value={quality}
                onChange={setAudioQuality}
                options={[
                  { value: "low", label: "Ahorro de datos (96 kbps)" },
                  { value: "standard", label: "Estándar (160 kbps Opus)" },
                  { value: "high", label: "Master / Alta (320 kbps)" },
                ]}
              />
            ) : (
              <span />
            )
          }
        />

        <SettingRow
          title="Frecuencia de afinación (440 Hz / 432 Hz)"
          description="Cambia el tono armónico base sin alterar la estructura rítmica de la canción."
          searchQuery={searchQuery}
          control={
            <div className="flex items-center gap-1.5 rounded-lg border border-border-primary bg-border-alpha-14 p-1">
              {(["440", "432"] as const).map((hz) => (
                <button
                  key={hz}
                  type="button"
                  onClick={() => {
                    setTuningHz(hz);
                    if (hz === "432") {
                      playerEngine.setIsPitchLinked(false);
                      playerEngine.setPitchSemitones(-0.3);
                    } else {
                      playerEngine.setPitchSemitones(0);
                    }
                  }}
                  className={`cursor-pointer rounded-md border-none px-3 py-1 text-[12px] font-[600] transition-colors ${
                    tuningHz === hz
                      ? "bg-text-primary text-bg-primary"
                      : "bg-transparent text-text-secondary hover:text-text-primary"
                  }`}
                >
                  {hz} Hz
                </button>
              ))}
            </div>
          }
        />

        <SettingRow
          title="Normalización de sonoridad (LUFS)"
          description="Equilibra el rango dinámico entre canciones para evitar saltos bruscos de volumen."
          searchQuery={searchQuery}
          control={
            <ToggleSwitch
              checked={normalization}
              onChange={setNormalization}
              ariaLabel="Normalización de volumen"
            />
          }
        />

        <SettingRow
          title="Transición continua (Gapless)"
          description="Precarga la siguiente pista en memoria para eliminar silencios entre canciones."
          searchQuery={searchQuery}
          control={
            <ToggleSwitch
              checked={gapless}
              onChange={setGapless}
              ariaLabel="Reproducción sin pausas"
            />
          }
        />
      </SettingSection>

      {/* 2. SoundTouchJS: Tonos, Pitch, Velocidad y Reverberación */}
      <SettingSection label="Motor SoundTouchJS · Tonos, Semitonos y Velocidad">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "normal", label: "Estudio 1.0x" },
                { id: "slowed", label: "Slowed + Reverb" },
                { id: "nightcore", label: "Nightcore +22%" },
                { id: "432hz", label: "Tono 432 Hz" },
                { id: "vinyl", label: "Vinilo Cálido" },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applySoundTouchPreset(p.id)}
                className="flex cursor-pointer items-center gap-1 rounded-lg border border-border-primary bg-border-alpha-14 px-2.5 py-1 text-[11.5px] font-[500] text-text-secondary transition-colors hover:bg-border-alpha-20 hover:text-text-primary"
              >
                <SparklesLine className="h-3 w-3" />
                <span>{p.label}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => applySoundTouchPreset("normal")}
            className="flex cursor-pointer items-center gap-1 rounded-lg border border-border-primary bg-transparent px-2.5 py-1 text-[11.5px] font-[500] text-text-tertiary hover:text-text-primary"
          >
            <Refresh2Line className="h-3.5 w-3.5" />
            <span>Restablecer</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-[14px] rounded-xl border border-border-primary/60 bg-border-alpha-14 p-[14px] md:grid-cols-2">
          <div className="flex flex-col gap-[6px]">
            <div className="flex items-center justify-between">
              <span className="text-[12.5px] font-[500] text-text-primary">
                Velocidad de reproducción
              </span>
              <span className="font-mono text-[12px] text-text-secondary">
                {Math.round((playbackRate || 1) * 100)}% ({(playbackRate || 1).toFixed(2)}x)
              </span>
            </div>
            <Slider
              value={Math.round((playbackRate || 1) * 100)}
              onChange={(val) => playerEngine.setPlaybackRate(val / 100)}
              min={50}
              max={200}
              unit="%"
              ariaLabel="Velocidad"
            />
          </div>

          <div className="flex flex-col gap-[6px]">
            <div className="flex items-center justify-between">
              <span className="text-[12.5px] font-[500] text-text-primary">
                Tono / Pitch (Semitonos)
              </span>
              <span className="font-mono text-[12px] text-text-secondary">
                {pitchSemitones > 0 ? `+${pitchSemitones}` : pitchSemitones} st
              </span>
            </div>
            <Slider
              value={pitchSemitones}
              onChange={(val) => playerEngine.setPitchSemitones(val)}
              min={-12}
              max={12}
              unit=" st"
              ariaLabel="Tono en semitonos"
            />
          </div>
        </div>

        <SettingRow
          title="Vincular Tono y Velocidad (Modo Cinta Analógica)"
          description="Al cambiar la velocidad, el tono sube o baja proporcionalmente como en un vinilo."
          searchQuery={searchQuery}
          control={
            <ToggleSwitch
              checked={isPitchLinked}
              onChange={(val) => playerEngine.setIsPitchLinked(val)}
              ariaLabel="Vincular tono y velocidad"
            />
          }
        />

        <SettingRow
          title="Conservar tono y velocidad al cambiar de canción"
          description="Mantiene tu configuración de SoundTouchJS activa en toda la cola de reproducción."
          searchQuery={searchQuery}
          control={
            <ToggleSwitch
              checked={keepSpeedAcrossTracks}
              onChange={(val) => playerEngine.setKeepSpeedAcrossTracks(val)}
              ariaLabel="Conservar velocidad entre pistas"
            />
          }
        />

        <SettingRow
          title="Reverberación Acústica (Impulse Convolver)"
          description="Añade espacialidad de sala en tiempo real sobre el flujo de audio."
          searchQuery={searchQuery}
          control={
            <div className="flex items-center gap-3">
              {isReverbEnabled && (
                <div className="w-[140px]">
                  <Slider
                    value={reverbLevel}
                    onChange={(val) => playerEngine.setReverbLevel(val)}
                    min={0}
                    max={100}
                    unit="%"
                    ariaLabel="Nivel de reverberación"
                  />
                </div>
              )}
              <ToggleSwitch
                checked={isReverbEnabled}
                onChange={(val) => playerEngine.setIsReverbEnabled(val)}
                ariaLabel="Reverberación"
              />
            </div>
          }
        />
      </SettingSection>

      {/* 3. Ecualizador de Frecuencias de 5 Bandas */}
      <SettingSection label="Ecualizador de Frecuencias (5 Bandas)">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "flat", label: "Plano (0 dB)" },
                { id: "bass", label: "Bass Boost" },
                { id: "vocal", label: "Voces y Letras" },
                { id: "warm", label: "Cálido Analógico" },
                { id: "electronic", label: "Electrónica / V-Shape" },
              ] as const
            ).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyEqPreset(preset.id)}
                className="cursor-pointer rounded-lg border border-border-primary bg-border-alpha-14 px-2.5 py-1 text-[11.5px] font-[500] text-text-secondary transition-colors hover:bg-border-alpha-20 hover:text-text-primary"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-5 gap-[12px] rounded-xl border border-border-primary/60 bg-border-alpha-14 p-[14px]">
          {(
            [
              [EQ_BANDS[0], sub, setSub],
              [EQ_BANDS[1], bass, setBass],
              [EQ_BANDS[2], mid, setMid],
              [EQ_BANDS[3], presence, setPresence],
              [EQ_BANDS[4], treble, setTreble],
            ] as const
          ).map(([band, value, setter]) => (
            <div key={band.key} className="flex flex-col gap-[6px]">
              <div className="flex items-center justify-between">
                <span className="text-[11.5px] font-[600] text-text-primary">{band.label}</span>
                <span className="font-mono text-[10.5px] text-text-tertiary">
                  {value > 0 ? `+${value}` : value}dB
                </span>
              </div>
              <span className="text-[10.5px] text-text-tertiary">{band.sub}</span>
              <Slider
                value={value}
                onChange={setter}
                min={-12}
                max={12}
                unit=" dB"
                ariaLabel={band.label}
              />
            </div>
          ))}
        </div>
      </SettingSection>

      {/* 4. Diagnóstico de Conectividad */}
      <SettingSection label={t("settings.connection.title")}>
        <SettingRow
          title={t("settings.connection.checks_title")}
          titleKey="settings.connection.checks_title"
          searchQuery={searchQuery}
          description={
            connChecks.length > 0 && connLastRunAt
              ? t("settings.connection.last_run", {
                  ok: connChecks.filter((c) => c.status === "ok").length,
                  total: connChecks.length,
                  time: new Date(connLastRunAt).toLocaleTimeString(),
                })
              : t("settings.connection.never_run")
          }
          control={
            <div className="flex items-center gap-[8px]">
              {dumpExported && (
                <Button
                  variant="secondary"
                  type="button"
                  onClick={async () => {
                    const targetPath = useConnectivityStore.getState().lastSavedDumpPath || undefined;
                    if (window.moodmElectron?.openExportFolder) {
                      await window.moodmElectron.openExportFolder(targetPath);
                    } else if (window.moodmElectron?.openDownloads) {
                      await window.moodmElectron.openDownloads(targetPath);
                    } else {
                      toast(t("settings.connection.open_folder"), "info");
                    }
                  }}
                  title={t("settings.connection.open_folder")}
                  aria-label={t("settings.connection.open_folder")}
                  className="!h-[34px] !w-[34px] !px-0"
                >
                  <FolderOpenLine size={18} />
                </Button>
              )}
              <Button
                variant="secondary"
                size="sm"
                type="button"
                disabled={connRunning}
                onClick={async () => {
                  const res = await runAndSaveDump();
                  if (res.success) {
                    setDumpExported(true);
                    toast(t("settings.connection.saved"), "success");
                  } else if (!res.canceled) {
                    toast(t("settings.connection.failed"), "error");
                  }
                }}
              >
                {connRunning
                  ? t("settings.connection.checking")
                  : t("settings.connection.button")}
              </Button>
            </div>
          }
        />
      </SettingSection>
    </div>
  );
}
