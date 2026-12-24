import { app, BrowserWindow, desktopCapturer, globalShortcut, ipcMain, screen } from "electron";
import path from "node:path";
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import type {
  NovaPosition,
  NovaSettings,
  NovaSize,
  NovaTheme,
} from "../src/features/nova/contracts";
import { bridgeRequest, type TaskbarInspectResult } from "./system-bridge.js";

import { NOVA_WIDTHS as PILL_WIDTHS } from "../src/features/nova/contracts";

const NOVA_APP_ID = "app.moodm.desktop.Nova";
const COLLAPSED_HEIGHT = 44;
const EXPANDED_WIDTH = 956;
const EXPANDED_HEIGHT = 582;

const VALID_POSITIONS: NovaPosition[] = [
  "left",
  "before-apps",
  "between-apps",
  "center",
  "after-apps",
  "right",
  "manual",
];

function hwndNumber(win: BrowserWindow): number {
  try {
    const buf = win.getNativeWindowHandle();
    if (!buf || buf.length < 4) return 0;
    if (buf.length >= 8 && process.arch === "x64") {
      return Number(buf.readBigUInt64LE(0));
    }
    return buf.readUInt32LE(0);
  } catch {
    return 0;
  }
}

export const NOVA_TOPMOST_FALLBACK_MS = 120_000;
export const NOVA_INSPECT_FALLBACK_MS = 120_000;
const NOVA_BRIDGE_TOPMOST_THROTTLE_MS = 3_000;

export class NovaManager {
  private novaWindow: BrowserWindow | null = null;
  private mainWindow: BrowserWindow | null = null;
  private latestState: any = null;
  private expanded = false;
  private taskbarInfo: TaskbarInspectResult | null = null;
  private topmostTimer: ReturnType<typeof setInterval> | null = null;
  private inspectTimer: ReturnType<typeof setInterval> | null = null;
  private showFallbackTimer: ReturnType<typeof setTimeout> | null = null;
  private displayDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private lastTopmostBridgeAt = 0;
  private lastUpdateStatus: string | null = null;
  private dismissedDuringPlayback = false;
  private maintenanceCleanup: (() => void) | null = null;
  private inspection: Promise<TaskbarInspectResult> | null = null;
  private lastAppliedBoundsKey = "";
  private lastCollisionInfo: {
    hasCollision: boolean;
    adjusted: boolean;
    requestedX: number;
    resolvedX: number;
    requestedWidth: number;
    resolvedWidth: number;
    collidingItems: string[];
  } | null = null;
  private lastFreeIntervals: Array<{ x: number; width: number }> = [];

  // Persisted settings
  private enabled = true;
  private position: NovaPosition = "before-apps";
  private size: NovaSize = "standard";
  private theme: NovaTheme = "obsidian";
  private solidBackground = true;
  private shortcut = "Control+Shift+N";
  private autoShowOnPlay = true;
  private alwaysOnTop = true;
  private offsetX = 0;
  private betweenSlot = 1;
  private manualCenter = 0.5;

  constructor(
    private preloadPath: string,
    private rendererDist: string,
  ) {
    this.loadPersistedSettings();
    this.registerIpcHandlers();
  }

  public setMainWindow(mainWindow: BrowserWindow | null) {
    this.mainWindow = mainWindow;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public isOpen(): boolean {
    return Boolean(this.novaWindow && !this.novaWindow.isDestroyed() && this.novaWindow.isVisible());
  }

  public isNovaVisible(): boolean {
    return this.isOpen();
  }

  public getSettings(): NovaSettings {
    return {
      enabled: this.enabled,
      position: this.position,
      size: this.size,
      theme: this.theme,
      solidBackground: this.solidBackground,
      shortcut: this.shortcut,
      autoShowOnPlay: this.autoShowOnPlay,
      alwaysOnTop: this.alwaysOnTop,
      offsetX: this.offsetX,
      betweenSlot: this.betweenSlot,
      manualCenter: this.manualCenter,
    };
  }

  private getSettingsFilePath(): string {
    return path.join(app.getPath("userData"), "nova-settings.json");
  }

  private loadPersistedSettings() {
    try {
      const filePath = this.getSettingsFilePath();
      if (!fs.existsSync(filePath)) return;
      const raw = JSON.parse(fs.readFileSync(filePath, "utf-8"));
      if (!raw || typeof raw !== "object") return;
      if (typeof raw.enabled === "boolean") this.enabled = raw.enabled;
      if (VALID_POSITIONS.includes(raw.position)) this.position = raw.position;
      if (raw.size === "compact" || raw.size === "standard" || raw.size === "wide") {
        this.size = raw.size;
      }
      if (["obsidian", "pure-black", "graphite", "titanium", "frost"].includes(raw.theme)) {
        this.theme = raw.theme;
      }
      if (typeof raw.solidBackground === "boolean") this.solidBackground = raw.solidBackground;
      if (typeof raw.shortcut === "string" && raw.shortcut.trim()) this.shortcut = raw.shortcut.trim();
      if (typeof raw.autoShowOnPlay === "boolean") this.autoShowOnPlay = raw.autoShowOnPlay;
      if (typeof raw.alwaysOnTop === "boolean") this.alwaysOnTop = raw.alwaysOnTop;
      if (Number.isFinite(raw.manualCenter)) this.manualCenter = Math.max(0, Math.min(1, raw.manualCenter));
      if (typeof raw.offsetX === "number" && Number.isFinite(raw.offsetX)) {
        this.offsetX = Math.max(-400, Math.min(400, Math.round(raw.offsetX)));
      }
      if (typeof raw.betweenSlot === "number" && Number.isFinite(raw.betweenSlot)) {
        this.betweenSlot = Math.max(0, Math.min(20, Math.round(raw.betweenSlot)));
      }
    } catch {}
  }

  private savePersistedSettings() {
    try {
      fs.writeFileSync(
        this.getSettingsFilePath(),
        JSON.stringify(this.getSettings(), null, 2),
        "utf-8",
      );
    } catch {}
  }

  public registerShortcut() {
    this.unregisterShortcut();
    if (!this.enabled || !this.shortcut) return;
    try {
      globalShortcut.register(this.shortcut, () => {
        this.toggleNova();
      });
    } catch {}
  }

  public unregisterShortcut() {
    if (!this.shortcut) return;
    try {
      globalShortcut.unregister(this.shortcut);
    } catch {}
  }

  private async refreshTaskbarInspection(repositionIfNeeded = true): Promise<TaskbarInspectResult> {
    try {
      this.inspection ??= bridgeRequest<TaskbarInspectResult>({ cmd: "taskbar_inspect" }, 4500)
        .finally(() => { this.inspection = null; });
      const info = await this.inspection;
      if (info && info.ok) {
        this.taskbarInfo = info;
        if (repositionIfNeeded && this.novaWindow && !this.novaWindow.isDestroyed() && this.novaWindow.isVisible()) {
          this.applyBoundsIfChanged();
        }
      }
      if (!info?.ok) {
        this.taskbarInfo = null;
        if (repositionIfNeeded) this.applyBoundsIfChanged();
      }
      return info || { ok: false, error: "Unavailable" };
    } catch {
      return { ok: false, error: "Unavailable" };
    }
  }

  private assertTopMost(throttleBridge = false) {
    if (!this.alwaysOnTop || !this.novaWindow || this.novaWindow.isDestroyed() || !this.novaWindow.isVisible()) {
      return;
    }
    try {
      this.novaWindow.setAlwaysOnTop(true, "screen-saver");
      this.novaWindow.moveTop();
      const now = Date.now();
      if (throttleBridge && now - this.lastTopmostBridgeAt < NOVA_BRIDGE_TOPMOST_THROTTLE_MS) {
        return;
      }
      const hwnd = hwndNumber(this.novaWindow);
      if (hwnd > 0) {
        this.lastTopmostBridgeAt = now;
        void bridgeRequest({ cmd: "keep_topmost", hwnd }, 1200);
      }
    } catch {}
  }

  private startMaintenanceTimers() {
    this.stopMaintenanceTimers();

    const cleanups: Array<() => void> = [];

    const onDisplayChanged = () => {
      if (this.displayDebounceTimer) {
        clearTimeout(this.displayDebounceTimer);
      }
      this.displayDebounceTimer = setTimeout(() => {
        this.displayDebounceTimer = null;
        if (this.novaWindow && !this.novaWindow.isDestroyed() && this.novaWindow.isVisible()) {
          void this.refreshTaskbarInspection(true);
          if (!this.expanded && !this.usesTaskbarButton()) {
            this.assertTopMost(true);
          }
        }
      }, 250);
    };

    if (typeof (screen as any)?.on === "function") {
      const s = screen as any;
      s.on("display-metrics-changed", onDisplayChanged);
      s.on("display-added", onDisplayChanged);
      s.on("display-removed", onDisplayChanged);
      cleanups.push(() => {
        if (typeof s.removeListener === "function") {
          s.removeListener("display-metrics-changed", onDisplayChanged);
          s.removeListener("display-added", onDisplayChanged);
          s.removeListener("display-removed", onDisplayChanged);
        }
      });
    }

    const onFocusOrShow = () => {
      if (!this.expanded && !this.usesTaskbarButton() && this.novaWindow && !this.novaWindow.isDestroyed() && this.novaWindow.isVisible()) {
        this.assertTopMost(true);
      }
    };

    if (this.novaWindow && !this.novaWindow.isDestroyed() && typeof this.novaWindow.on === "function") {
      const novaWin = this.novaWindow;
      novaWin.on("show", onFocusOrShow);
      novaWin.on("blur", onFocusOrShow);
      novaWin.on("focus", onFocusOrShow);
      cleanups.push(() => {
        if (!novaWin.isDestroyed() && typeof novaWin.removeListener === "function") {
          novaWin.removeListener("show", onFocusOrShow);
          novaWin.removeListener("blur", onFocusOrShow);
          novaWin.removeListener("focus", onFocusOrShow);
        }
      });
    }

    if (this.mainWindow && !this.mainWindow.isDestroyed() && typeof this.mainWindow.on === "function") {
      const mainWin = this.mainWindow;
      mainWin.on("focus", onFocusOrShow);
      mainWin.on("blur", onFocusOrShow);
      mainWin.on("show", onFocusOrShow);
      mainWin.on("restore", onFocusOrShow);
      cleanups.push(() => {
        if (!mainWin.isDestroyed() && typeof mainWin.removeListener === "function") {
          mainWin.removeListener("focus", onFocusOrShow);
          mainWin.removeListener("blur", onFocusOrShow);
          mainWin.removeListener("show", onFocusOrShow);
          mainWin.removeListener("restore", onFocusOrShow);
        }
      });
    }

    this.maintenanceCleanup = () => {
      for (const fn of cleanups) {
        try { fn(); } catch {}
      }
    };

    // Very low-frequency safety fallback only while Nova is actively visible on screen;
    // display-metrics-changed and window focus/restore events drive immediate updates.
    this.topmostTimer = setInterval(() => {
      if (!this.enabled || this.expanded || this.usesTaskbarButton()) return;
      if (this.novaWindow && !this.novaWindow.isDestroyed() && this.novaWindow.isVisible() && !this.novaWindow.isMinimized()) {
        this.assertTopMost(true);
      }
    }, NOVA_TOPMOST_FALLBACK_MS);

    this.inspectTimer = setInterval(() => {
      if (!this.enabled) return;
      if (this.novaWindow && !this.novaWindow.isDestroyed() && this.novaWindow.isVisible() && !this.novaWindow.isMinimized()) {
        void this.refreshTaskbarInspection(true);
      }
    }, NOVA_INSPECT_FALLBACK_MS);
  }

  private stopMaintenanceTimers() {
    if (this.maintenanceCleanup) {
      this.maintenanceCleanup();
      this.maintenanceCleanup = null;
    }
    if (this.displayDebounceTimer) {
      clearTimeout(this.displayDebounceTimer);
      this.displayDebounceTimer = null;
    }
    if (this.topmostTimer) {
      clearInterval(this.topmostTimer);
      this.topmostTimer = null;
    }
    if (this.inspectTimer) {
      clearInterval(this.inspectTimer);
      this.inspectTimer = null;
    }
    if (this.showFallbackTimer) {
      clearTimeout(this.showFallbackTimer);
      this.showFallbackTimer = null;
    }
  }

  private applyBoundsIfChanged() {
    if (!this.novaWindow || this.novaWindow.isDestroyed()) return;
    const b = this.getWindowBounds(this.expanded);
    const key = `${b.x},${b.y},${b.width},${b.height}`;
    if (key === this.lastAppliedBoundsKey) return;
    this.lastAppliedBoundsKey = key;
    this.novaWindow.setBounds(b);
  }

  private resolvePlacement() {
    const primary = screen.getPrimaryDisplay();
    const displayBounds = primary.bounds;
    const workArea = primary.workArea;

    const tbRect = this.taskbarInfo?.ok && this.taskbarInfo.taskbarRect ? this.taskbarInfo.taskbarRect : null;
    const tbLeft = tbRect ? tbRect.x : displayBounds.x;
    const tbWidth = tbRect ? tbRect.width : displayBounds.width;
    const tbHeight = tbRect ? tbRect.height : Math.max(44, displayBounds.y + displayBounds.height - (workArea.y + workArea.height));
    const tbTop = tbRect ? tbRect.y : displayBounds.y + displayBounds.height - tbHeight;

    const requestedWidth = PILL_WIDTHS[this.size] || PILL_WIDTHS.standard;
    let pillWidth = requestedWidth;
    const trayBound =
      this.taskbarInfo?.ok && this.taskbarInfo.trayLeft && this.taskbarInfo.trayLeft > tbLeft + 240
        ? this.taskbarInfo.trayLeft
        : tbLeft + tbWidth - 190;
    const startBound =
      this.taskbarInfo?.ok && this.taskbarInfo.startRight && this.taskbarInfo.startRight > tbLeft
        ? this.taskbarInfo.startRight
        : tbLeft + 58;
    const appsLeft =
      this.taskbarInfo?.ok && typeof this.taskbarInfo.appsLeft === "number" && this.taskbarInfo.appsLeft > 0
        ? this.taskbarInfo.appsLeft
        : Math.round(tbLeft + tbWidth / 2 - 140);
    const appsRight =
      this.taskbarInfo?.ok && typeof this.taskbarInfo.appsRight === "number" && this.taskbarInfo.appsRight > 0
        ? this.taskbarInfo.appsRight
        : Math.round(tbLeft + tbWidth / 2 + 140);
    const items = this.taskbarInfo?.ok && Array.isArray(this.taskbarInfo.items) ? this.taskbarInfo.items : [];
    const systemRects =
      this.taskbarInfo?.ok && Array.isArray(this.taskbarInfo.systemRects) ? this.taskbarInfo.systemRects : [];
    const widgetsRight =
      this.taskbarInfo?.ok && typeof this.taskbarInfo.widgetsRight === "number" && this.taskbarInfo.widgetsRight > tbLeft
        ? this.taskbarInfo.widgetsRight
        : 0;

    let pillX = Math.round(tbLeft + (tbWidth - pillWidth) / 2);

    if (this.position === "left") {
      const leftAnchor =
        this.taskbarInfo?.alignment === "center"
          ? Math.max(tbLeft + 12, widgetsRight ? widgetsRight + 10 : tbLeft + 12)
          : Math.max(tbLeft + 12, startBound + 12, widgetsRight ? widgetsRight + 10 : 0);
      pillX = Math.round(leftAnchor);
    } else if (this.position === "before-apps") {
      const dockEdge =
        this.taskbarInfo?.alignment === "center" && systemRects.length > 0
          ? Math.min(
              appsLeft,
              ...systemRects
                .filter((s) => s.x >= appsLeft - 260 && s.x <= appsLeft)
                .map((s) => s.x),
            )
          : appsLeft;
      const candidate = Math.round(dockEdge - pillWidth - 12);
      pillX = candidate >= tbLeft + 8 ? candidate : Math.round(tbLeft + 12);
    } else if (this.position === "after-apps") {
      const candidate = Math.round(appsRight + 12);
      pillX = Math.min(Math.round(trayBound - pillWidth - 12), candidate);
    } else if (this.position === "right") {
      pillX = Math.round(trayBound - pillWidth - 12);
    } else if (this.position === "between-apps") {
      if (items.length >= 2) {
        const splitIdx = Math.max(0, Math.min(items.length - 2, this.betweenSlot));
        const leftItem = items[splitIdx];
        const rightItem = items[splitIdx + 1];
        const midX = (leftItem.x + leftItem.width + rightItem.x) / 2;
        pillX = Math.round(midX - pillWidth / 2);
      } else {
        pillX = Math.round(tbLeft + (tbWidth - pillWidth) / 2);
      }
    }

    if (this.position === "manual") pillX = Math.round(tbLeft + this.manualCenter * tbWidth - pillWidth / 2);
    pillX += this.offsetX;
    pillX = Math.max(tbLeft + 6, Math.min(trayBound - pillWidth - 6, pillX));
    const requestedX = pillX;
    const freeIntervalsOut: Array<{ x: number; width: number }> = [];
    let collidingItems: string[] = [];

    // Real collision avoidance against taskbar apps, Windows chrome buttons & system tray
    if (this.taskbarInfo?.ok && (items.length > 0 || systemRects.length > 0)) {
      const pad = 6;
      const rawObstacles: Array<{ left: number; right: number; label: string }> = [
        ...items.map((it) => ({
          left: it.x - pad,
          right: it.x + it.width + pad,
          label: it.name || "App",
        })),
        ...systemRects.map((s) => ({
          left: s.x - pad,
          right: s.x + s.width + pad,
          label: s.name || s.id || "Sistema",
        })),
      ].filter((o) => Number.isFinite(o.left) && Number.isFinite(o.right) && o.right > o.left);

      if (systemRects.length === 0 && this.taskbarInfo.alignment !== "center" && startBound > tbLeft) {
        rawObstacles.push({ left: tbLeft, right: startBound + pad, label: "Inicio" });
      }

      const sortedObs = rawObstacles.sort((a, b) => a.left - b.left);
      const merged: Array<{ left: number; right: number }> = [];
      for (const ob of sortedObs) {
        const last = merged[merged.length - 1];
        if (!last || ob.left > last.right) {
          merged.push({ left: ob.left, right: ob.right });
        } else {
          last.right = Math.max(last.right, ob.right);
        }
      }

      const safeMin = tbLeft + 6;
      const safeMax = Math.max(safeMin + 120, Math.round(trayBound - 6));
      const freeIntervals: Array<{ start: number; end: number; width: number }> = [];
      let cursor = safeMin;
      for (const ob of merged) {
        if (ob.left > cursor) {
          const end = Math.min(ob.left, safeMax);
          if (end > cursor) {
            freeIntervals.push({ start: cursor, end, width: end - cursor });
          }
        }
        cursor = Math.max(cursor, ob.right);
      }
      if (cursor < safeMax) {
        freeIntervals.push({ start: cursor, end: safeMax, width: safeMax - cursor });
      }
      for (const iv of freeIntervals) {
        freeIntervalsOut.push({ x: iv.start, width: iv.width });
      }

      collidingItems = sortedObs
        .filter((ob) => pillX < ob.right && pillX + pillWidth > ob.left)
        .map((ob) => ob.label);

      if (collidingItems.length > 0 && freeIntervals.length > 0) {
        const fullCandidates = freeIntervals.filter((iv) => iv.width >= pillWidth);
        if (fullCandidates.length > 0) {
          const targetCenter = pillX + pillWidth / 2;
          let bestDist = Infinity;
          let bestX = fullCandidates[0].start;
          for (const iv of fullCandidates) {
            const clampedX = Math.max(iv.start, Math.min(iv.end - pillWidth, pillX));
            const dist = Math.abs(clampedX + pillWidth / 2 - targetCenter);
            if (dist < bestDist) {
              bestDist = dist;
              bestX = clampedX;
            }
          }
          pillX = Math.round(bestX);
        } else {
          const widest = [...freeIntervals].sort((a, b) => b.width - a.width)[0];
          if (widest && widest.width >= 164) {
            pillWidth = Math.max(164, Math.min(pillWidth, widest.width));
            pillX = Math.round(widest.start + (widest.width - pillWidth) / 2);
          }
        }
      }
    }

    this.lastFreeIntervals = freeIntervalsOut;
    this.lastCollisionInfo = {
      hasCollision: collidingItems.length > 0,
      adjusted: pillX !== requestedX || pillWidth !== requestedWidth,
      requestedX,
      resolvedX: pillX,
      requestedWidth,
      resolvedWidth: pillWidth,
      collidingItems,
    };

    return {
      displayBounds,
      tbLeft,
      tbTop,
      tbWidth,
      tbHeight,
      pillX,
      pillWidth,
    };
  }

  private usesTaskbarButton(): boolean {
    return process.platform === "win32" && this.position === "between-apps";
  }

  public getWindowBounds(isExpanded = this.expanded): { x: number; y: number; width: number; height: number } {
    if (this.usesTaskbarButton()) {
      const area = screen.getPrimaryDisplay().workArea;
      const width = Math.min(isExpanded ? EXPANDED_WIDTH : PILL_WIDTHS[this.size], area.width);
      const height = Math.min(isExpanded ? EXPANDED_HEIGHT : COLLAPSED_HEIGHT, area.height);
      const anchor = this.taskbarInfo?.items?.find(item =>
        item.id?.replace(/^Appid:\s*/i, "").toLowerCase() === NOVA_APP_ID.toLowerCase());
      const center = anchor ? anchor.x + anchor.width / 2 : area.x + area.width / 2;
      const x = Math.max(area.x, Math.min(area.x + area.width - width, Math.round(center + this.offsetX - width / 2)));
      const barTop = this.taskbarInfo?.taskbarRect?.y ?? area.y + area.height;
      const y = Math.max(area.y, Math.min(area.y + area.height, barTop) - height - 6);
      this.lastCollisionInfo = null;
      this.lastFreeIntervals = [];
      return { x, y, width, height };
    }
    const {
      displayBounds,
      tbLeft,
      tbTop,
      tbWidth,
      tbHeight,
      pillX,
      pillWidth,
    } = this.resolvePlacement();

    if (!isExpanded) {
      const fits = this.lastFreeIntervals.some(gap => pillX >= gap.x && pillX + pillWidth <= gap.x + gap.width);
      const safeFallback = process.platform === "win32" &&
        (!fits || tbHeight < COLLAPSED_HEIGHT || tbTop + COLLAPSED_HEIGHT > displayBounds.y + displayBounds.height);
      const rawPillY = safeFallback
        ? Math.min(tbTop, screen.getPrimaryDisplay().workArea.y + screen.getPrimaryDisplay().workArea.height) - COLLAPSED_HEIGHT - 6
        : Math.round(tbTop + (tbHeight - COLLAPSED_HEIGHT) / 2);
      const pillY = Math.max(
        displayBounds.y,
        Math.min(displayBounds.y + displayBounds.height - COLLAPSED_HEIGHT, rawPillY),
      );
      return { x: pillX, y: pillY, width: pillWidth, height: COLLAPSED_HEIGHT };
    }

    const totalHeight = EXPANDED_HEIGHT;
    const totalWidth = Math.min(EXPANDED_WIDTH, tbWidth - 16);
    const pillCenterX = pillX + pillWidth / 2;
    const expandedX = Math.max(
      tbLeft + 8,
      Math.min(tbLeft + tbWidth - totalWidth - 8, Math.round(pillCenterX - totalWidth / 2)),
    );
    const expandedY = Math.max(
      displayBounds.y + 8,
      Math.round(tbTop + Math.max(2, (tbHeight - COLLAPSED_HEIGHT) / 2) + COLLAPSED_HEIGHT - totalHeight),
    );

    return { x: expandedX, y: expandedY, width: totalWidth, height: totalHeight };
  }

  public showNova() {
    if (!this.enabled) return;
    this.dismissedDuringPlayback = false;

    this.registerShortcut();
    void this.refreshTaskbarInspection(true);

    if (this.novaWindow && !this.novaWindow.isDestroyed()) {
      this.applyBoundsIfChanged();
      if (this.alwaysOnTop) {
        this.novaWindow.setAlwaysOnTop(true, "screen-saver");
      }
      this.novaWindow.showInactive();
      this.assertTopMost();
      this.startMaintenanceTimers();
      this.novaWindow.webContents.send("nova:settings-changed", this.getSettings());
      if (this.latestState) {
        this.novaWindow.webContents.send("nova:state", this.latestState);
      }
      return;
    }

    this.createNovaWindow();
  }

  public closeNova() {
    if (this.lastUpdateStatus === "playing") {
      this.dismissedDuringPlayback = true;
    }
    this.stopMaintenanceTimers();
    this.expanded = false;
    this.lastAppliedBoundsKey = "";
    if (this.novaWindow && !this.novaWindow.isDestroyed()) {
      this.novaWindow.close();
      this.novaWindow = null;
    }
  }

  public toggleNova(): boolean {
    if (!this.enabled) {
      this.closeNova();
      return false;
    }
    if (this.novaWindow && !this.novaWindow.isDestroyed() && this.novaWindow.isVisible()) {
      this.closeNova();
      return false;
    }
    this.showNova();
    return true;
  }

  public destroy() {
    this.stopMaintenanceTimers();
    this.unregisterShortcut();
    if (this.novaWindow && !this.novaWindow.isDestroyed()) {
      this.novaWindow.destroy();
      this.novaWindow = null;
    }
  }

  private createNovaWindow() {
    const bounds = this.getWindowBounds();
    this.lastAppliedBoundsKey = `${bounds.x},${bounds.y},${bounds.width},${bounds.height}`;

    const win = new BrowserWindow({
      ...bounds,
      title: "Moodm Nova",
      frame: false,
      transparent: true,
      backgroundColor: "#00000000",
      hasShadow: false,
      resizable: false,
      movable: false,
      minimizable: this.usesTaskbarButton(),
      maximizable: false,
      skipTaskbar: !this.usesTaskbarButton(),
      alwaysOnTop: this.alwaysOnTop,
      // The regular unowned window can acquire its own draggable taskbar button.
      focusable: true,
      show: false,
      webPreferences: {
        preload: this.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        devTools: !app.isPackaged,
        webSecurity: true,
        backgroundThrottling: true,
      },
    });
    this.novaWindow = win;
    if (process.platform === "win32") {
      win.setAppDetails({ appId: NOVA_APP_ID });
      win.on("page-title-updated", event => event.preventDefault());
    }

    try {
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    } catch {}
    if (this.alwaysOnTop) {
      try {
        win.setAlwaysOnTop(true, "screen-saver");
      } catch {}
    }

    win.webContents.on("will-navigate", (event) => event.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));

    const targetUrl = process.env.VITE_DEV_SERVER_URL
      ? `${process.env.VITE_DEV_SERVER_URL}#/nova`
      : `${pathToFileURL(path.join(this.rendererDist, "index.html")).href}#/nova`;
    void win.loadURL(targetUrl);

    const presentWindow = () => {
      if (!this.enabled || win.isDestroyed() || this.novaWindow !== win) return;
      this.applyBoundsIfChanged();
      if (this.alwaysOnTop) {
        win.setAlwaysOnTop(true, "screen-saver");
      }
      win.showInactive();
      this.assertTopMost();
      this.startMaintenanceTimers();
      win.webContents.send("nova:settings-changed", this.getSettings());
      if (this.latestState) {
        win.webContents.send("nova:state", this.latestState);
      }
    };

    win.once("ready-to-show", presentWindow);

    if (this.showFallbackTimer) {
      clearTimeout(this.showFallbackTimer);
    }
    this.showFallbackTimer = setTimeout(() => {
      this.showFallbackTimer = null;
      if (this.enabled && !win.isDestroyed() && this.novaWindow === win && !win.isVisible()) {
        presentWindow();
      }
    }, 1200);

    win.on("closed", () => {
      this.stopMaintenanceTimers();
      if (this.novaWindow === win) {
        this.novaWindow = null;
      }
      this.expanded = false;
      this.lastAppliedBoundsKey = "";
    });
  }

  public async captureTaskbarSnapshot() {
    const primary = screen.getPrimaryDisplay();
    const displayBounds = primary.bounds;
    const workArea = primary.workArea;
    const fallbackTbHeight = Math.max(44, displayBounds.y + displayBounds.height - (workArea.y + workArea.height));

    const win = this.novaWindow && !this.novaWindow.isDestroyed() ? this.novaWindow : null;
    const wasVisible = Boolean(win && win.isVisible());
    if (win && wasVisible && typeof win.setOpacity === "function") {
      try {
        win.setOpacity(0);
        await new Promise((r) => setTimeout(r, 45));
      } catch {}
    }

    let bridgeSnap: (TaskbarInspectResult & { snapshotDataUrl?: string }) | null = null;
    try {
      bridgeSnap = await bridgeRequest<TaskbarInspectResult & { snapshotDataUrl?: string }>(
        { cmd: "taskbar_snapshot" },
        3500,
      );
      if (bridgeSnap?.ok) {
        this.taskbarInfo = bridgeSnap;
      }
    } finally {
      if (win && !win.isDestroyed() && wasVisible && typeof win.setOpacity === "function") {
        try {
          win.setOpacity(1);
        } catch {}
      }
    }

    let snapshotDataUrl = bridgeSnap?.snapshotDataUrl;
    if (!snapshotDataUrl) {
      try {
        const sources = await desktopCapturer.getSources({
          types: ["screen"],
          thumbnailSize: { width: displayBounds.width, height: displayBounds.height },
        });
        const src = sources[0];
        if (src && !src.thumbnail.isEmpty()) {
          const thumbSize = src.thumbnail.getSize();
          const cropH = Math.max(40, Math.min(thumbSize.height, bridgeSnap?.taskbarRect?.height || fallbackTbHeight));
          const cropY = Math.max(0, thumbSize.height - cropH);
          const cropped = src.thumbnail.crop({
            x: 0,
            y: cropY,
            width: thumbSize.width,
            height: cropH,
          });
          snapshotDataUrl = cropped.toDataURL();
        }
      } catch {}
    }

    const previewBounds = this.getWindowBounds(false);
    return {
      ...(this.taskbarInfo || { ok: false }),
      ...(bridgeSnap || {}),
      snapshotDataUrl,
      previewBounds,
      freeIntervals: this.lastFreeIntervals,
      collision: this.lastCollisionInfo || undefined,
      screenSize: { width: displayBounds.width, height: displayBounds.height },
    };
  }

  private registerIpcHandlers() {
    ipcMain.on("nova:update-state", (event, state: any) => {
      if (
        !this.mainWindow ||
        event.sender !== this.mainWindow.webContents ||
        event.senderFrame !== this.mainWindow.webContents.mainFrame
      ) {
        return;
      }
      this.latestState = state;
      const nextStatus = typeof state?.status === "string" ? state.status : null;
      this.lastUpdateStatus = nextStatus;
      if (nextStatus !== "playing") {
        this.dismissedDuringPlayback = false;
      }
      const shouldAutoShow =
        this.enabled &&
        this.autoShowOnPlay &&
        nextStatus === "playing" &&
        !this.dismissedDuringPlayback;

      if (this.novaWindow && !this.novaWindow.isDestroyed()) {
        if (this.novaWindow.isVisible()) {
          this.novaWindow.webContents.send("nova:state", state);
        } else if (shouldAutoShow) {
          this.novaWindow.webContents.send("nova:state", state);
          this.novaWindow.showInactive();
          this.assertTopMost();
          this.startMaintenanceTimers();
        }
      } else if (shouldAutoShow) {
        this.showNova();
      }
    });

    ipcMain.on("nova:set-expanded", (event, expanded: unknown) => {
      if (
        !this.novaWindow ||
        event.sender !== this.novaWindow.webContents ||
        event.senderFrame !== this.novaWindow.webContents.mainFrame ||
        typeof expanded !== "boolean"
      ) {
        return;
      }
      this.expanded = expanded;
      this.applyBoundsIfChanged();
      if (expanded) {
        this.assertTopMost();
      }
    });

    ipcMain.on("nova:send-action", (event, action: any) => {
      const source = event.sender;
      if (
        (source !== this.mainWindow?.webContents && source !== this.novaWindow?.webContents) ||
        !action ||
        typeof action.type !== "string"
      ) {
        return;
      }
      if (action.type === "closeNova") {
        this.closeNova();
        return;
      }
      if (action.type === "focusMainWindow") {
        if (this.mainWindow && !this.mainWindow.isDestroyed()) {
          if (this.mainWindow.isMinimized()) {
            this.mainWindow.restore();
          }
          this.mainWindow.show();
          this.mainWindow.focus();
        }
        return;
      }
      if (this.mainWindow && !this.mainWindow.isDestroyed()) {
        this.mainWindow.webContents.send("nova:action", action);
      }
    });

    ipcMain.handle("nova:get-initial-state", () => {
      return this.latestState;
    });

    ipcMain.handle("nova:get-settings", () => {
      return this.getSettings();
    });

    ipcMain.handle("nova:inspect-taskbar", async () => {
      const info = await this.refreshTaskbarInspection(true);
      const previewBounds = this.getWindowBounds(false);
      return {
        ...info,
        previewBounds,
        freeIntervals: this.lastFreeIntervals,
        collision: this.lastCollisionInfo || undefined,
      };
    });

    ipcMain.handle("nova:capture-taskbar", async () => {
      return await this.captureTaskbarSnapshot();
    });

    ipcMain.handle("nova:get-preview-bounds", () => {
      const previewBounds = this.getWindowBounds(false);
      return {
        previewBounds,
        taskbarInfo: this.taskbarInfo,

        freeIntervals: this.lastFreeIntervals,
        collision: this.lastCollisionInfo || undefined,
        screenSize: screen.getPrimaryDisplay().bounds,
      };
    });

    ipcMain.handle("nova:toggle", () => {
      return this.toggleNova();
    });

    ipcMain.handle("nova:is-open", () => {
      return Boolean(this.novaWindow && !this.novaWindow.isDestroyed() && this.novaWindow.isVisible());
    });

    ipcMain.on("nova:close", () => {
      this.closeNova();
    });

    ipcMain.on("nova:update-settings", (_event, settings: Partial<NovaSettings>) => {
      if (!settings || typeof settings !== "object") return;

      const wasEnabled = this.enabled;
      const isBulkStartupSync =
        "autoShowOnPlay" in settings &&
        "alwaysOnTop" in settings &&
        "shortcut" in settings &&
        "theme" in settings;
      let boundsChanged = false;

      if (typeof settings.enabled === "boolean") {
        this.enabled = settings.enabled;
        if (!this.enabled) {
          this.closeNova();
          this.unregisterShortcut();
        } else {
          this.registerShortcut();
        }
      }

      if (settings.position && VALID_POSITIONS.includes(settings.position)) {
        if (this.position !== settings.position) {
          const wasManual = this.position === "manual";
          const hadButton = this.usesTaskbarButton();
          this.position = settings.position;
          if (hadButton !== this.usesTaskbarButton() && this.novaWindow && !this.novaWindow.isDestroyed()) {
            this.novaWindow.setSkipTaskbar(!this.usesTaskbarButton());
            this.novaWindow.setMinimizable(this.usesTaskbarButton());
          }
          if ((wasManual !== (this.position === "manual") || hadButton !== this.usesTaskbarButton()) && this.novaWindow?.isVisible()) {
            this.startMaintenanceTimers();
          }
          boundsChanged = true;
        }
      }

      if (settings.size === "compact" || settings.size === "standard" || settings.size === "wide") {
        if (this.size !== settings.size) {
          this.size = settings.size;
          boundsChanged = true;
        }
      }

      if (settings.theme && ["obsidian", "pure-black", "graphite", "titanium", "frost"].includes(settings.theme)) {
        this.theme = settings.theme;
      }

      if (typeof settings.solidBackground === "boolean") {
        this.solidBackground = settings.solidBackground;
      }

      if (typeof settings.shortcut === "string" && settings.shortcut.trim()) {
        const nextShortcut = settings.shortcut.trim();
        if (nextShortcut !== this.shortcut) {
          this.shortcut = nextShortcut;
          if (this.enabled) {
            this.registerShortcut();
          }
        }
      }

      if (typeof settings.autoShowOnPlay === "boolean") {
        this.autoShowOnPlay = settings.autoShowOnPlay;
      }

      if (typeof settings.alwaysOnTop === "boolean") {
        this.alwaysOnTop = settings.alwaysOnTop;
        if (this.novaWindow && !this.novaWindow.isDestroyed()) {
          this.novaWindow.setAlwaysOnTop(this.alwaysOnTop, "screen-saver");
        }
      }

      if (typeof settings.offsetX === "number" && Number.isFinite(settings.offsetX)) {
        const nextOffset = Math.max(-400, Math.min(400, Math.round(settings.offsetX)));
        if (this.offsetX !== nextOffset) {
          this.offsetX = nextOffset;
          boundsChanged = true;
        }
      }

      if (typeof settings.manualCenter === "number" && Number.isFinite(settings.manualCenter)) {
        this.manualCenter = Math.max(0, Math.min(1, settings.manualCenter));
        boundsChanged = true;
      }
      if (typeof settings.betweenSlot === "number" && Number.isFinite(settings.betweenSlot)) {
        const nextSlot = Math.max(0, Math.min(20, Math.round(settings.betweenSlot)));
        if (this.betweenSlot !== nextSlot) {
          this.betweenSlot = nextSlot;
          boundsChanged = true;
        }
      }

      const isVisible = Boolean(this.novaWindow && !this.novaWindow.isDestroyed() && this.novaWindow.isVisible());
      if (boundsChanged && this.novaWindow && !this.novaWindow.isDestroyed()) {
        if (isVisible) {
          void this.refreshTaskbarInspection(true);
        }
        this.applyBoundsIfChanged();
      }

      const shouldAutoPresentFromSettings =
        this.enabled &&
        !isVisible &&
        ((!wasEnabled && settings.enabled === true) || (settings.enabled === true && !isBulkStartupSync));

      if (shouldAutoPresentFromSettings) {
        this.showNova();
      }

      const fullSettings = this.getSettings();
      if (this.novaWindow && !this.novaWindow.isDestroyed()) {
        this.novaWindow.webContents.send("nova:settings-changed", fullSettings);
      }
      if (this.mainWindow && !this.mainWindow.isDestroyed()) {
        this.mainWindow.webContents.send("nova:settings-changed", fullSettings);
      }

      this.savePersistedSettings();
    });
  }
}
