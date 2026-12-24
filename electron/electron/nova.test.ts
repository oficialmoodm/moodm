import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listeners: new Map<string, (...args: any[]) => void>(),
  windows: [] as any[],
  screenListeners: new Map<string, Set<(...args: any[]) => void>>(),
}));

vi.mock("electron", async () => {
  const { EventEmitter } = await import("node:events");
  class Window extends EventEmitter {
    bounds: any;
    visible = false;
    destroyed = false;
    webContents = Object.assign(new EventEmitter(), {
      mainFrame: {},
      send: vi.fn(),
      setWindowOpenHandler: vi.fn(),
    });
    constructor(options: any) {
      super();
      this.bounds = { x: options.x, y: options.y, width: options.width, height: options.height };
      mocks.windows.push(this);
    }
    isDestroyed() { return this.destroyed; }
    isVisible() { return this.visible; }
    getBounds() { return this.bounds; }
    setBounds(bounds: any) { this.bounds = bounds; }
    showInactive() { this.visible = true; this.emit("show"); }
    show() { this.visible = true; this.emit("show"); }
    hide() { this.visible = false; }
    close() { this.visible = false; this.destroyed = true; this.emit("closed"); }
    destroy() { this.destroyed = true; this.emit("closed"); }
    setAlwaysOnTop = vi.fn();
    moveTop = vi.fn();
    getNativeWindowHandle() { return Buffer.alloc(8); }
    setAppDetails = vi.fn();
    setSkipTaskbar = vi.fn();
    setMinimizable = vi.fn();
    setVisibleOnAllWorkspaces() {}
    loadURL() {}
  }
  return {
    BrowserWindow: Window,
    desktopCapturer: {
      getSources: vi.fn().mockResolvedValue([]),
    },
    ipcMain: {
      on: (name: string, fn: any) => mocks.listeners.set(name, fn),
      handle: vi.fn(),
    },
    screen: {
      getPrimaryDisplay: () => ({
        bounds: { x: 0, y: 0, width: 1920, height: 1080 },
        workArea: { x: 0, y: 0, width: 1920, height: 1032 },
      }),
      on: (event: string, fn: (...args: any[]) => void) => {
        if (!mocks.screenListeners.has(event)) mocks.screenListeners.set(event, new Set());
        mocks.screenListeners.get(event)!.add(fn);
      },
      removeListener: (event: string, fn: (...args: any[]) => void) => {
        mocks.screenListeners.get(event)?.delete(fn);
      },
      emit: (event: string, ...args: any[]) => {
        for (const fn of mocks.screenListeners.get(event) || []) fn(...args);
      },
    },
    app: { getPath: () => "", getAppPath: () => "" },
    globalShortcut: { unregister: vi.fn(), register: vi.fn() },
  };
});

import { NOVA_INSPECT_FALLBACK_MS, NOVA_TOPMOST_FALLBACK_MS, NovaManager } from "./nova";

describe("Nova taskbar widget window", () => {
  beforeEach(() => {
    mocks.listeners.clear();
    mocks.windows.length = 0;
  });

  it("creates Nova window docked in the Windows taskbar with pill bounds and customizable settings", () => {
    const manager = new NovaManager("preload", "renderer");
    manager.showNova();
    const window = mocks.windows[0];
    window.emit("ready-to-show");

    // Collapsed pill: width 348, height 44, positioned in 48px taskbar strip
    expect(window.getBounds()).toMatchObject({ width: 348, height: 44 });
    expect(window.getBounds().y).toBe(process.platform === "win32" ? 982 : 1034);

    // Expand to full 3-column HUD popover
    const resize = mocks.listeners.get("nova:set-expanded")!;
    resize({ sender: window.webContents, senderFrame: window.webContents.mainFrame }, true);
    expect(window.getBounds()).toMatchObject({ width: 956, height: 582 });

    // Collapse back to taskbar pill
    resize({ sender: window.webContents, senderFrame: window.webContents.mainFrame }, false);
    expect(window.getBounds()).toMatchObject({ width: 348, height: 44 });

    // Update settings: left position, compact size
    const updateSettings = mocks.listeners.get("nova:update-settings")!;
    updateSettings({}, { position: "left", size: "compact" });
    expect(window.getBounds()).toMatchObject({ x: 70, width: 194, height: 44 });

    // Update settings: right position, wide size
    updateSettings({}, { position: "right", size: "wide" });
    expect(window.getBounds()).toMatchObject({ x: 1920 - 398 - 202, width: 398, height: 44 });

    // Enabling in settings spawns window even if not previously created/shown
    window.hide();
    updateSettings({}, { enabled: true, position: "center", size: "standard" });
    expect(manager.isEnabled()).toBe(true);
    expect(window.getBounds()).toMatchObject({ width: 348, height: 44 });

    manager.destroy();
  });

  it("avoids taskbar app button rects when placing Nova in before-apps or between-apps", () => {
    const manager = new NovaManager("preload", "renderer");
    (manager as any).taskbarInfo = {
      ok: true,
      tbLeft: 0,
      tbTop: 1032,
      tbWidth: 1920,
      tbHeight: 48,
      startRight: 60,
      trayLeft: 1700,
      appsLeft: 700,
      appsRight: 1120,
      dpiScale: 1,
      items: [
        { name: "Edge", x: 700, width: 48 },
        { name: "Spotify", x: 752, width: 48 },
        { name: "Code", x: 1072, width: 48 },
      ],
    };

    const overlapsAny = (x: number, width: number) =>
      (manager as any).taskbarInfo.items.some((it: { x: number; width: number }) => x < it.x + it.width + 6 && x + width > it.x - 6);

    (manager as any).position = "before-apps";
    const beforeBounds = manager.getWindowBounds(false);
    expect(beforeBounds.x + beforeBounds.width).toBeLessThanOrEqual(700);
    expect(overlapsAny(beforeBounds.x, beforeBounds.width)).toBe(false);

    (manager as any).position = "between-apps";
    (manager as any).betweenSlot = 0;
    const betweenNarrow = manager.getWindowBounds(false);
    if (process.platform === "win32") {
      expect(betweenNarrow.y + betweenNarrow.height).toBeLessThan(1032);
      const button = { id: "Appid: app.moodm.desktop.Nova", x: 930, width: 44 };
      (manager as any).taskbarInfo.items.push(button);
      expect(manager.getWindowBounds(false).x).toBe(930 + 22 - 174);
      button.x += 142;
      expect(manager.getWindowBounds(false).x).toBe(1072 + 22 - 174);
      expect(manager.getWindowBounds(true).x).toBe(1072 + 22 - 478);
    } else {
      expect(overlapsAny(betweenNarrow.x, betweenNarrow.width)).toBe(false);
    }

    // Windows 11 centered taskbar with Widgets button & Start/Search/TaskView system chrome
    (manager as any).taskbarInfo = {
      ok: true,
      alignment: "center",
      taskbarMode: "win11-xaml-docked",
      tbLeft: 0,
      tbTop: 1032,
      tbWidth: 1920,
      tbHeight: 48,
      startRight: 710,
      widgetsRight: 118,
      trayLeft: 1700,
      appsLeft: 712,
      appsRight: 1120,
      dpiScale: 1,
      systemRects: [
        { id: "WidgetsButton", name: "Widgets", x: 10, width: 108 },
        { id: "StartButton", name: "Start", x: 640, width: 44 },
        { id: "TaskViewButton", name: "Task View", x: 686, width: 24 },
      ],
      items: [
        { name: "Edge", x: 712, width: 48 },
        { name: "Spotify", x: 764, width: 48 },
      ],
    };

    const overlapsSysOrApps = (x: number, width: number) =>
      [...(manager as any).taskbarInfo.items, ...(manager as any).taskbarInfo.systemRects].some(
        (it: { x: number; width: number }) => x < it.x + it.width + 6 && x + width > it.x - 6,
      );

    (manager as any).position = "before-apps";
    const centeredBefore = manager.getWindowBounds(false);
    expect(overlapsSysOrApps(centeredBefore.x, centeredBefore.width)).toBe(false);
    expect(centeredBefore.x).toBeGreaterThanOrEqual(118 + 6);

    (manager as any).position = "left";
    const centeredLeft = manager.getWindowBounds(false);
    expect(overlapsSysOrApps(centeredLeft.x, centeredLeft.width)).toBe(false);
    expect(centeredLeft.x).toBeGreaterThanOrEqual(120);

    // OffsetX must never push Nova into overlapping app icons or system chrome
    (manager as any).position = "before-apps";
    (manager as any).offsetX = 180;
    const offsetPushed = manager.getWindowBounds(false);
    expect(overlapsSysOrApps(offsetPushed.x, offsetPushed.width)).toBe(false);

    // Center position with centered apps must dodge apps and pick nearest free gap
    (manager as any).offsetX = 0;
    (manager as any).position = "center";
    const centerBounds = manager.getWindowBounds(false);
    expect(overlapsSysOrApps(centerBounds.x, centerBounds.width)).toBe(false);

    // Crowded taskbar shrinks pill width smoothly to fit widest available free gap >= 164px
    (manager as any).taskbarInfo = {
      ok: true,
      alignment: "left",
      tbLeft: 0,
      tbTop: 1032,
      tbWidth: 1920,
      tbHeight: 48,
      startRight: 80,
      trayLeft: 1700,
      appsLeft: 84,
      appsRight: 1450,
      dpiScale: 1,
      systemRects: [{ id: "StartButton", name: "Start", x: 0, width: 80 }],
      items: [
        { name: "App1", x: 84, width: 650 },
        { name: "App2", x: 740, width: 710 },
      ],
    };
    (manager as any).position = "after-apps";
    (manager as any).size = "wide";
    const crowdedBounds = manager.getWindowBounds(false);
    expect(crowdedBounds.width).toBeGreaterThanOrEqual(164);
    expect(crowdedBounds.width).toBeLessThanOrEqual(240);
    expect(crowdedBounds.x).toBeGreaterThanOrEqual(1456);
    expect(crowdedBounds.x + crowdedBounds.width).toBeLessThanOrEqual(1694);

    // Manual drops are normalized to the native bar and fall back above a full bar.
    (manager as any).position = "manual";
    (manager as any).size = "compact";
    (manager as any).manualCenter = 0.81;
    expect(manager.getWindowBounds(false).x).toBe(Math.round(1920 * 0.81 - 194 / 2));
    (manager as any).taskbarInfo.items = [{ x: 0, width: 1700, name: "Dock" }];
    if (process.platform === "win32") expect(manager.getWindowBounds(false).y + 44).toBeLessThan(1032);
    manager.destroy();
  });

  it("defers Nova window creation on cold start until playback starts or user opens it, and avoids high-frequency UIA polling", async () => {
    const manager = new NovaManager("preload", "renderer");
    const mainWin = {
      isDestroyed: () => false,
      isMinimized: () => false,
      webContents: { mainFrame: {}, send: vi.fn() },
      on: vi.fn(),
      removeListener: vi.fn(),
    } as any;
    manager.setMainWindow(mainWin);

    const updateSettings = mocks.listeners.get("nova:update-settings")!;
    const updateState = mocks.listeners.get("nova:update-state")!;

    // Bulk startup settings sync must not spawn the Nova window
    updateSettings({}, {
      enabled: true,
      autoShowOnPlay: true,
      alwaysOnTop: true,
      shortcut: "Control+Shift+N",
      theme: "obsidian",
    });
    expect(mocks.windows).toHaveLength(0);

    // Idle or paused state updates on cold start must not spawn the Nova window
    const mainSender = { sender: mainWin.webContents, senderFrame: mainWin.webContents.mainFrame };
    updateState(mainSender, { status: "idle", track: null });
    updateState(mainSender, { status: "paused", track: { title: "Paused Track" } });
    expect(mocks.windows).toHaveLength(0);

    // Low-frequency fallback timers replace 900ms/1500ms UIA storms
    expect(NOVA_TOPMOST_FALLBACK_MS).toBeGreaterThanOrEqual(10_000);
    expect(NOVA_INSPECT_FALLBACK_MS).toBeGreaterThanOrEqual(10_000);

    // Transition to playing spawns Nova when autoShowOnPlay is enabled
    updateState(mainSender, { status: "playing", track: { title: "Playing Track" } });
    expect(mocks.windows).toHaveLength(1);
    const novaWin = mocks.windows[0];
    novaWin.emit("ready-to-show");
    expect(novaWin.isVisible()).toBe(true);

    // Closing Nova during active playback must not immediately re-open on subsequent position ticks
    manager.closeNova();
    expect(mocks.windows).toHaveLength(1);
    updateState(mainSender, { status: "playing", positionMs: 1200, track: { title: "Playing Track" } });
    expect(mocks.windows).toHaveLength(1);

    // Pausing and resuming playback allows autoShowOnPlay to present Nova again
    updateState(mainSender, { status: "paused", positionMs: 1500 });
    updateState(mainSender, { status: "playing", positionMs: 1600 });
    expect(mocks.windows).toHaveLength(2);
    mocks.windows[1].emit("ready-to-show");

    // Screen display change listener is registered while open and cleaned up on destroy
    expect(mocks.screenListeners.get("display-metrics-changed")?.size).toBe(1);
    manager.destroy();
    expect(mocks.screenListeners.get("display-metrics-changed")?.size ?? 0).toBe(0);
  });
});

