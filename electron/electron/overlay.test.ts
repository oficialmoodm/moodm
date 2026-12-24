import { beforeEach, describe, expect, it, vi } from "vitest";


const mocks = vi.hoisted(() => ({
  listeners: new Map<string, (...args: any[]) => void>(),
  handlers: new Map<string, (...args: any[]) => any>(),
  windows: [] as any[],
}));
vi.mock("electron", async () => {
  const { EventEmitter } = await import("node:events");
  class Window extends EventEmitter {
    bounds: any; visible = false; destroyed = false;
    webContents = Object.assign(new EventEmitter(), { mainFrame: {}, send: vi.fn(), setWindowOpenHandler: vi.fn() });
    constructor(options: any) { super(); this.bounds = { x: options.x, y: options.y, width: options.width, height: options.height }; mocks.windows.push(this); }
    isDestroyed() { return this.destroyed; }
    isVisible() { return this.visible; }
    getBounds() { return this.bounds; }
    setBounds(bounds: any) { this.bounds = bounds; }
    showInactive() { this.visible = true; }
    hide() { this.visible = false; }
    destroy() { this.destroyed = true; this.emit("closed"); }
    setAlwaysOnTop() {}
    loadURL = vi.fn();
  }
  return {
    BrowserWindow: Window,
    ipcMain: {
      on: (name: string, fn: any) => mocks.listeners.set(name, fn),
      handle: (name: string, fn: any) => mocks.handlers.set(name, fn),
    },
    screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }), getDisplayMatching: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }) },
    app: { getPath: () => "" }, globalShortcut: { unregister: vi.fn(), register: vi.fn() },
  };
});
import { OVERLAY_ANIMATION_INTERVAL_MS, OverlayManager } from "./overlay";

describe("Moodm widget window", () => {
  beforeEach(() => { mocks.listeners.clear(); mocks.handlers.clear(); mocks.windows.length = 0; });
  it("opens the Moodm archive style and switches layouts on the same window", () => {
    const manager = new OverlayManager("preload", "renderer");
    const save = vi.spyOn(manager as any, "savePersistedSettings").mockImplementation(() => {});
    try {
      const select = mocks.listeners.get("overlay:update-settings")!;
      select({}, { widgetStyle: "moodm-archive" });
      manager.showOverlay();
      const overlay = mocks.windows[0];
      expect(overlay.loadURL).toHaveBeenCalledWith(expect.stringContaining("#/overlay?style=moodm-archive"));
      expect(overlay.getBounds()).toMatchObject({ width: 480, height: 96 });
      mocks.listeners.get("overlay:set-expanded")!({ sender: overlay.webContents, senderFrame: overlay.webContents.mainFrame }, true);
      expect(overlay.getBounds()).toMatchObject({ width: 570, height: 300 });
      select({}, { widgetStyle: "capsule-base" });
      expect(overlay.getBounds()).toMatchObject({ width: 320, height: 52 });
      select({}, { widgetStyle: "original" });
      expect(overlay.getBounds()).toMatchObject({ width: 320, height: 56 });
      expect(overlay.webContents.send).toHaveBeenCalledWith("overlay:settings-changed", expect.objectContaining({ widgetStyle: "original" }));
    } finally {
      save.mockRestore();
      manager.destroy();
    }
  });
  it("only accepts valid resize requests from its own main frame and retains its size on reopening", () => {
    const manager = new OverlayManager("preload", "renderer");
    manager.showOverlay();
    const window = mocks.windows[0];
    window.emit("ready-to-show");
    expect(window.getBounds()).toMatchObject({ width: 320, height: 56 });
    const resize = mocks.listeners.get("overlay:set-expanded")!;
    resize({ sender: {}, senderFrame: window.webContents.mainFrame }, true);
    resize({ sender: window.webContents, senderFrame: {} }, true);
    resize({ sender: window.webContents, senderFrame: window.webContents.mainFrame }, "true");
    expect(window.getBounds()).toMatchObject({ width: 320, height: 56 });
    resize({ sender: window.webContents, senderFrame: window.webContents.mainFrame }, true);
    expect(window.getBounds()).toMatchObject({ width: 640, height: 276 });
    window.hide();
    manager.showOverlay();
    expect(mocks.windows).toHaveLength(1);
    expect(window.isVisible()).toBe(true);
    expect(window.getBounds()).toMatchObject({ width: 640, height: 276 });
    resize({ sender: window.webContents, senderFrame: window.webContents.mainFrame }, false);
    expect(window.getBounds()).toMatchObject({ width: 320, height: 56 });
    manager.destroy();
  });

  it("uses >=16ms bounds easing interval and skips forwarding overlay:state when hidden or closed", () => {
    expect(OVERLAY_ANIMATION_INTERVAL_MS).toBeGreaterThanOrEqual(16);

    const manager = new OverlayManager("preload", "renderer");
    const mainWin = {
      isDestroyed: () => false,
      webContents: { mainFrame: {}, send: vi.fn() },
      on: vi.fn(),
      getBounds: () => ({ x: 0, y: 0, width: 1200, height: 780 }),
    } as any;
    manager.setMainWindow(mainWin);

    const updateState = mocks.listeners.get("overlay:update-state")!;
    const getInitial = mocks.handlers.get("overlay:get-initial-state")!;
    const mainSender = { sender: mainWin.webContents, senderFrame: mainWin.webContents.mainFrame };

    // When window is not created yet, latestState is stored without spawning a window
    updateState(mainSender, { status: "playing", positionMs: 100 });
    expect(mocks.windows).toHaveLength(0);
    expect(getInitial()).toEqual({ status: "playing", positionMs: 100 });

    // Create window (hidden before ready-to-show) -> still must not forward IPC
    manager.showOverlay();
    const overlayWin = mocks.windows[0];
    expect(overlayWin.isVisible()).toBe(false);
    updateState(mainSender, { status: "playing", positionMs: 250 });
    expect(overlayWin.webContents.send).not.toHaveBeenCalledWith("overlay:state", { status: "playing", positionMs: 250 });

    // Once visible, updates forward cleanly
    overlayWin.emit("ready-to-show");
    expect(overlayWin.isVisible()).toBe(true);
    updateState(mainSender, { status: "playing", positionMs: 500 });
    expect(overlayWin.webContents.send).toHaveBeenCalledWith("overlay:state", { status: "playing", positionMs: 500 });

    // Once hidden again, forwarding stops while latestState continues updating
    overlayWin.hide();
    updateState(mainSender, { status: "paused", positionMs: 900 });
    expect(overlayWin.webContents.send).not.toHaveBeenCalledWith("overlay:state", { status: "paused", positionMs: 900 });
    expect(getInitial()).toEqual({ status: "paused", positionMs: 900 });

    manager.destroy();
  });
});

