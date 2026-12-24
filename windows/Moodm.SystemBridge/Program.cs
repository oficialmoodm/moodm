using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Automation;
using Microsoft.Win32;

namespace Moodm.SystemBridge
{
    internal static class Program
    {
        private static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 16 * 1024 * 1024 };

        [DllImport("user32.dll")]
        private static extern bool SetProcessDPIAware();

        [DllImport("user32.dll")]
        private static extern bool SetProcessDpiAwarenessContext(IntPtr dpiFlag);

        private static readonly IntPtr DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = new IntPtr(-4);

        private static void EnablePerMonitorDpi()
        {
            try
            {
                if (SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2)) return;
            }
            catch { }
            try { SetProcessDPIAware(); } catch { }
        }

        [STAThread]
        private static int Main(string[] args)
        {
            EnablePerMonitorDpi();
            var utf8 = new UTF8Encoding(false);
            Console.SetOut(new StreamWriter(Console.OpenStandardOutput(), utf8) { AutoFlush = true });
            if (args.Length > 0 && args[0] == "--once")
            {
                string input = args.Length > 1 ? args[1] : "{\"cmd\":\"taskbar_inspect\"}";

                Console.WriteLine(HandleLine(input));
                return 0;
            }

            Console.SetIn(new StreamReader(Console.OpenStandardInput(), utf8));

            string line;
            while ((line = Console.ReadLine()) != null)
            {
                line = line.Trim();
                if (line.Length == 0) continue;
                string id = "";
                try
                {
                    var req = Json.Deserialize<Dictionary<string, object>>(line);
                    if (req != null && req.ContainsKey("id")) id = Convert.ToString(req["id"], CultureInfo.InvariantCulture) ?? "";
                    var result = Dispatch(req);
                    if (!string.IsNullOrEmpty(id)) result["id"] = id;
                    Console.WriteLine(Json.Serialize(result));
                }
                catch (Exception ex)
                {
                    Console.WriteLine(Json.Serialize(new Dictionary<string, object>
                    {
                        { "id", id },
                        { "ok", false },
                        { "error", ex.Message }
                    }));
                }
            }
            return 0;
        }

        private static string HandleLine(string line)
        {
            try
            {
                var req = Json.Deserialize<Dictionary<string, object>>(line);
                return Json.Serialize(Dispatch(req));
            }
            catch (Exception ex)
            {
                return Json.Serialize(new Dictionary<string, object> { { "ok", false }, { "error", ex.Message } });
            }
        }

        private static Dictionary<string, object> Dispatch(Dictionary<string, object> req)
        {
            string cmd = req != null && req.ContainsKey("cmd") ? Convert.ToString(req["cmd"], CultureInfo.InvariantCulture) : "";
            string appId = req != null && req.ContainsKey("appId") ? Convert.ToString(req["appId"], CultureInfo.InvariantCulture) : "";
            string appName = req != null && req.ContainsKey("appName") ? Convert.ToString(req["appName"], CultureInfo.InvariantCulture) : "";

            switch (cmd)
            {
                case "ping":
                    return new Dictionary<string, object> { { "ok", true }, { "pong", true } };
                case "volume_get":
                    return WasapiVolume.GetVolume(appId, appName);
                case "volume_set":
                    double level = req != null && req.ContainsKey("level")
                        ? Convert.ToDouble(req["level"], CultureInfo.InvariantCulture)
                        : 1.0;
                    return WasapiVolume.SetVolume((float)Math.Max(0.0, Math.Min(1.0, level)), appId, appName);
                case "taskbar_inspect":
                    return TaskbarInspector.Inspect(false);
                case "taskbar_snapshot":
                    return TaskbarInspector.Inspect(true);
                case "keep_topmost":
                    long hwndVal = req != null && req.ContainsKey("hwnd")
                        ? Convert.ToInt64(req["hwnd"], CultureInfo.InvariantCulture)
                        : 0;
                    return TaskbarInspector.KeepTopMost(new IntPtr(hwndVal));
                case "shift_taskbar_apps":
                    int targetX = req != null && req.ContainsKey("targetX") ? Convert.ToInt32(req["targetX"], CultureInfo.InvariantCulture) : 0;
                    int gapW = req != null && req.ContainsKey("gapWidth") ? Convert.ToInt32(req["gapWidth"], CultureInfo.InvariantCulture) : 0;
                    double scale = req != null && req.ContainsKey("dpiScale") ? Convert.ToDouble(req["dpiScale"], CultureInfo.InvariantCulture) : 1.0;
                    return TaskbarInspector.ShiftTaskbarApps(targetX, gapW, scale);
                case "restore_taskbar_apps":
                    return TaskbarInspector.ShiftTaskbarApps(0, 0, 1.0);
                default:
                    return new Dictionary<string, object> { { "ok", false }, { "error", "Unknown command: " + cmd } };
            }
        }
    }

    internal static class TaskbarInspector
    {
        [StructLayout(LayoutKind.Sequential)]
        public struct RECT { public int Left, Top, Right, Bottom; }

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern IntPtr FindWindow(string lpClassName, string lpWindowName);

        [DllImport("user32.dll")]
        private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

        [DllImport("user32.dll")]
        private static extern uint GetDpiForWindow(IntPtr hwnd);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

        private static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);
        private const uint SWP_NOSIZE = 0x0001;
        private const uint SWP_NOMOVE = 0x0002;
        private const uint SWP_NOACTIVATE = 0x0010;
        private const uint SWP_SHOWWINDOW = 0x0040;

        [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        private static extern IntPtr FindWindowEx(IntPtr parentHandle, IntPtr childAfter, string lclassName, string windowTitle);

        public static Dictionary<string, object> KeepTopMost(IntPtr hwnd)
        {
            if (hwnd == IntPtr.Zero) return new Dictionary<string, object> { { "ok", false } };
            bool ok = SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
            return new Dictionary<string, object> { { "ok", ok } };
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct POINT { public int X, Y; }

        [DllImport("user32.dll", SetLastError = true)]
        private static extern int MapWindowPoints(IntPtr hWndFrom, IntPtr hWndTo, ref POINT lpPoints, int cPoints);

        private static IntPtr _shiftedHwnd = IntPtr.Zero;
        private static int _origClientX;
        private static int _origClientY;
        private static int _origWidth;
        private static int _origHeight;

        public static Dictionary<string, object> ShiftTaskbarApps(int targetX, int gapWidth, double dpiScale)
        {
            IntPtr tb = FindWindow("Shell_TrayWnd", null);
            if (tb == IntPtr.Zero) return new Dictionary<string, object> { { "ok", false }, { "shifted", false } };
            try
            {
                if (gapWidth <= 0)
                {
                    if (_shiftedHwnd != IntPtr.Zero)
                    {
                        bool restored = SetWindowPos(_shiftedHwnd, IntPtr.Zero, _origClientX, _origClientY, _origWidth, _origHeight, 0x0004 | SWP_NOACTIVATE);
                        _shiftedHwnd = IntPtr.Zero;
                        return new Dictionary<string, object> { { "ok", true }, { "shifted", false }, { "restored", restored }, { "taskbarMode", "win32-rebar" } };
                    }
                    return new Dictionary<string, object> { { "ok", true }, { "shifted", false }, { "restored", false } };
                }

                IntPtr rebar = FindWindowEx(tb, IntPtr.Zero, "ReBarWindow32", null);
                IntPtr taskSw = rebar != IntPtr.Zero ? FindWindowEx(rebar, IntPtr.Zero, "MSTaskSwWClass", null) : IntPtr.Zero;
                IntPtr taskList = taskSw != IntPtr.Zero ? FindWindowEx(taskSw, IntPtr.Zero, "MSTaskListWClass", null) : IntPtr.Zero;
                if (taskList != IntPtr.Zero && taskSw != IntPtr.Zero)
                {
                    RECT r;
                    if (GetWindowRect(taskList, out r))
                    {
                        POINT pt = new POINT { X = r.Left, Y = r.Top };
                        MapWindowPoints(IntPtr.Zero, taskSw, ref pt, 1);
                        if (_shiftedHwnd != taskList)
                        {
                            _shiftedHwnd = taskList;
                            _origClientX = pt.X;
                            _origClientY = pt.Y;
                            _origWidth = r.Right - r.Left;
                            _origHeight = r.Bottom - r.Top;
                        }

                        int pxGap = (int)Math.Round(gapWidth * Math.Max(1.0, dpiScale));
                        int pxTarget = (int)Math.Round(targetX * Math.Max(1.0, dpiScale));
                        if (pxTarget <= r.Left + pxGap && _origWidth > pxGap + 80)
                        {
                            int newX = _origClientX + pxGap + 12;
                            int newW = Math.Max(80, _origWidth - pxGap - 12);
                            bool swpOk = SetWindowPos(taskList, IntPtr.Zero, newX, _origClientY, newW, _origHeight, 0x0004 | SWP_NOACTIVATE);
                            RECT afterRect;
                            bool verifiedMoved = swpOk && GetWindowRect(taskList, out afterRect) &&
                                (Math.Abs(afterRect.Left - r.Left) >= 8 || Math.Abs((afterRect.Right - afterRect.Left) - _origWidth) >= 8);
                            return new Dictionary<string, object>
                            {
                                { "ok", true },
                                { "shifted", verifiedMoved },
                                { "taskbarMode", verifiedMoved ? "win32-rebar" : "win11-xaml-docked" }
                            };
                        }
                    }
                }
            }
            catch { }
            return new Dictionary<string, object> { { "ok", true }, { "shifted", false }, { "taskbarMode", "win11-xaml-docked" } };
        }

        public static Dictionary<string, object> Inspect(bool includeSnapshot = false)
        {
            IntPtr tb = FindWindow("Shell_TrayWnd", null);
            if (tb == IntPtr.Zero)
            {
                return new Dictionary<string, object>
                {
                    { "ok", false },
                    { "error", "Shell_TrayWnd not found" }
                };
            }

            RECT tbRect;
            GetWindowRect(tb, out tbRect);

            double dpiScale = 1.0;
            try
            {
                uint dpi = GetDpiForWindow(tb);
                if (dpi >= 72 && dpi <= 480) dpiScale = dpi / 96.0;
            }
            catch { }

            int alignment = 1; // Win11 default = 1 (center), 0 = left
            try
            {
                using (var key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced"))
                {
                    if (key != null)
                    {
                        object v = key.GetValue("TaskbarAl");
                        if (v != null) alignment = Convert.ToInt32(v, CultureInfo.InvariantCulture);
                    }
                }
            }
            catch { }

            var items = new List<Dictionary<string, object>>();
            var systemRects = new List<Dictionary<string, object>>();
            double appsLeft = double.MaxValue;
            double appsRight = 0;
            double startRight = 0;
            double widgetsRight = 0;
            double trayLeft = (tbRect.Right - tbRect.Left) / dpiScale;

            IntPtr rebar = FindWindowEx(tb, IntPtr.Zero, "ReBarWindow32", null);
            IntPtr taskSw = rebar != IntPtr.Zero ? FindWindowEx(rebar, IntPtr.Zero, "MSTaskSwWClass", null) : IntPtr.Zero;
            IntPtr taskList = taskSw != IntPtr.Zero ? FindWindowEx(taskSw, IntPtr.Zero, "MSTaskListWClass", null) : IntPtr.Zero;

            try
            {
                var root = AutomationElement.FromHandle(tb);
                var cache = new CacheRequest { TreeScope = TreeScope.Subtree, TreeFilter = Automation.ControlViewCondition };
                cache.Add(AutomationElement.AutomationIdProperty);
                cache.Add(AutomationElement.ClassNameProperty);
                cache.Add(AutomationElement.NameProperty);
                cache.Add(AutomationElement.BoundingRectangleProperty);
                CollectTaskbarButtons(root.GetUpdatedCache(cache), 0, dpiScale, items, systemRects, ref appsLeft, ref appsRight, ref startRight, ref widgetsRight, ref trayLeft);
                items.Sort((a, b) => ((double)a["x"]).CompareTo((double)b["x"]));
            }
            catch { }

            if (appsLeft == double.MaxValue) appsLeft = alignment == 0 ? Math.Max(startRight + 8, 120) : 0;

            string snapshotDataUrl = null;
            if (includeSnapshot)
            {
                snapshotDataUrl = CaptureTaskbarBitmapDataUrl(tbRect);
            }

            var result = new Dictionary<string, object>
            {
                { "ok", true },
                { "dpiScale", dpiScale },
                { "alignment", alignment == 0 ? "left" : "center" },
                { "taskbarMode", taskList != IntPtr.Zero ? "win32-rebar" : "win11-xaml-docked" },
                { "taskbarRect", new Dictionary<string, object>
                    {
                        { "x", Math.Round(tbRect.Left / dpiScale) },
                        { "y", Math.Round(tbRect.Top / dpiScale) },
                        { "width", Math.Round((tbRect.Right - tbRect.Left) / dpiScale) },
                        { "height", Math.Round((tbRect.Bottom - tbRect.Top) / dpiScale) }
                    }
                },
                { "startRight", Math.Round(startRight) },
                { "widgetsRight", Math.Round(widgetsRight) },
                { "appsLeft", Math.Round(appsLeft) },
                { "appsRight", Math.Round(appsRight) },
                { "trayLeft", Math.Round(trayLeft) },
                { "systemRects", systemRects },
                { "items", items }
            };
            if (!string.IsNullOrEmpty(snapshotDataUrl))
            {
                result["snapshotDataUrl"] = snapshotDataUrl;
            }
            return result;
        }

        private static string CaptureTaskbarBitmapDataUrl(RECT tbRect)
        {
            int pxW = tbRect.Right - tbRect.Left;
            int pxH = tbRect.Bottom - tbRect.Top;
            if (pxW <= 0 || pxH <= 0) return null;
            try
            {
                using (var raw = new Bitmap(pxW, pxH, PixelFormat.Format32bppArgb))
                {
                    using (var g = Graphics.FromImage(raw))
                    {
                        g.CopyFromScreen(tbRect.Left, tbRect.Top, 0, 0, new System.Drawing.Size(pxW, pxH), CopyPixelOperation.SourceCopy);
                    }
                    using (var ms = new MemoryStream())
                    {
                        raw.Save(ms, ImageFormat.Png);
                        return "data:image/png;base64," + Convert.ToBase64String(ms.ToArray());
                    }
                }
            }
            catch
            {
                return null;
            }
        }

        private static void CollectTaskbarButtons(
            AutomationElement node,
            int depth,
            double dpiScale,
            List<Dictionary<string, object>> items,
            List<Dictionary<string, object>> systemRects,
            ref double appsLeft,
            ref double appsRight,
            ref double startRight,
            ref double widgetsRight,
            ref double trayLeft)
        {
            if (node == null || depth > 7) return;
            var children = node.CachedChildren;
            if (children == null) return;
            foreach (AutomationElement child in children)
            {
                try
                {
                    var cur = child.Cached;
                    var rect = cur.BoundingRectangle;
                    if (!rect.IsEmpty && rect.Width > 8 && rect.Height > 12)
                    {
                        double lx = rect.X / dpiScale;
                        double ly = rect.Y / dpiScale;
                        double lw = rect.Width / dpiScale;
                        double lh = rect.Height / dpiScale;
                        string aid = cur.AutomationId ?? "";
                        string cls = cur.ClassName ?? "";
                        string name = cur.Name ?? "";

                        if (cls.Contains("SystemTray") || aid.Contains("SystemTray") || cls == "TrayNotifyWnd" || cls.Contains("ClockButton") || aid.Contains("NotificationCenter") || aid.Contains("QuickSettings") || aid.Contains("ShowDesktop") || aid.Contains("OverflowButton"))
                        {
                            if (lx > 200 && lx < trayLeft) trayLeft = lx;
                        }
                        else if (aid.StartsWith("Appid:", StringComparison.OrdinalIgnoreCase) || cls.Contains("TaskListButton") || cls.Contains("TaskbarFrame.TaskList") || aid.StartsWith("TaskbarButton", StringComparison.OrdinalIgnoreCase))
                        {
                            appsLeft = Math.Min(appsLeft, lx);
                            appsRight = Math.Max(appsRight, lx + lw);
                            items.Add(new Dictionary<string, object>
                            {
                                { "index", items.Count },
                                { "id", aid },
                                { "name", name },
                                { "x", Math.Round(lx) },
                                { "y", Math.Round(ly) },
                                { "width", Math.Round(lw) },
                                { "height", Math.Round(lh) }
                            });
                        }
                        else if (aid == "StartButton" || aid == "SearchButton" || aid == "SearchBox" || aid == "TaskViewButton" || aid == "WidgetsButton" || aid == "CopilotButton" || aid == "ChatButton" || cls.Contains("ExperienceToggleButton") || cls.Contains("SearchPill"))
                        {
                            systemRects.Add(new Dictionary<string, object>
                            {
                                { "id", aid },
                                { "name", name },
                                { "x", Math.Round(lx) },
                                { "y", Math.Round(ly) },
                                { "width", Math.Round(lw) },
                                { "height", Math.Round(lh) }
                            });
                            if (aid == "WidgetsButton" && (lx + lw) < 600)
                            {
                                widgetsRight = Math.Max(widgetsRight, lx + lw);
                            }
                            else if (aid != "WidgetsButton" && (lx + lw) < 1200)
                            {
                                startRight = Math.Max(startRight, lx + lw);
                            }
                        }
                    }

                    CollectTaskbarButtons(child, depth + 1, dpiScale, items, systemRects, ref appsLeft, ref appsRight, ref startRight, ref widgetsRight, ref trayLeft);
                }
                catch
                {
                    continue;
                }
            }
        }
    }

    internal static class WasapiVolume
    {
        private static readonly Guid CLSID_MMDeviceEnumerator = new Guid("BCDE0395-E52F-467C-8E3D-C4579291692E");
        private static readonly Guid IID_IAudioSessionManager2 = new Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F");
        private static readonly Guid IID_IAudioEndpointVolume = new Guid("5CDF2C82-841E-4546-9722-0CF74078229A");

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern IntPtr OpenProcess(uint dwDesiredAccess, bool bInheritHandle, int dwProcessId);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool CloseHandle(IntPtr hObject);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetApplicationUserModelId(IntPtr hProcess, ref uint applicationUserModelIdLength, StringBuilder applicationUserModelId);

        private const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;

        private enum EDataFlow { eRender = 0, eCapture = 1, eAll = 2 }
        private enum ERole { eConsole = 0, eMultimedia = 1, eCommunications = 2 }
        private enum AudioSessionState { Inactive = 0, Active = 1, Expired = 2 }

        [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IMMDeviceEnumerator
        {
            int NotImpl1();
            [PreserveSig] int GetDefaultAudioEndpoint(EDataFlow dataFlow, ERole role, out IMMDevice ppDevice);
        }

        [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IMMDevice
        {
            [PreserveSig] int Activate(ref Guid iid, uint dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
        }

        [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IAudioSessionManager2
        {
            int NotImpl1();
            int NotImpl2();
            [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator SessionEnum);
        }

        [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IAudioSessionEnumerator
        {
            [PreserveSig] int GetCount(out int SessionCount);
            [PreserveSig] int GetSession(int SessionCount, out IAudioSessionControl Session);
        }

        [ComImport, Guid("F4B1A599-7266-4319-A8CA-E70ACB11E8CD"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IAudioSessionControl
        {
            [PreserveSig] int GetState(out AudioSessionState pRetVal);
            [PreserveSig] int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
        }

        [ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IAudioSessionControl2
        {
            [PreserveSig] int GetState(out AudioSessionState pRetVal);
            [PreserveSig] int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
            [PreserveSig] int SetDisplayName([MarshalAs(UnmanagedType.LPWStr)] string Value, ref Guid EventContext);
            [PreserveSig] int GetIconPath([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
            [PreserveSig] int SetIconPath([MarshalAs(UnmanagedType.LPWStr)] string Value, ref Guid EventContext);
            [PreserveSig] int GetGroupingParam(out Guid pRetVal);
            [PreserveSig] int SetGroupingParam(ref Guid Override, ref Guid EventContext);
            [PreserveSig] int NotImpl1(IntPtr client);
            [PreserveSig] int NotImpl2(IntPtr client);
            [PreserveSig] int GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
            [PreserveSig] int GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string pRetVal);
            [PreserveSig] int GetProcessId(out uint pRetVal);
            [PreserveSig] int IsSystemSoundsSession();
        }

        [ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface ISimpleAudioVolume
        {
            [PreserveSig] int SetMasterVolume(float fLevel, ref Guid EventContext);
            [PreserveSig] int GetMasterVolume(out float pfLevel);
            [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, ref Guid EventContext);
            [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool pbMute);
        }

        [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IAudioEndpointVolume
        {
            int NotImpl1();
            int NotImpl2();
            int GetChannelCount(out uint pnChannelCount);
            [PreserveSig] int SetMasterVolumeLevel(float fLevelDB, ref Guid pguidEventContext);
            [PreserveSig] int SetMasterVolumeLevelScalar(float fLevel, ref Guid pguidEventContext);
            [PreserveSig] int GetMasterVolumeLevel(out float pfLevelDB);
            [PreserveSig] int GetMasterVolumeLevelScalar(out float pfLevel);
            int SetChannelVolumeLevel();
            int SetChannelVolumeLevelScalar();
            int GetChannelVolumeLevel();
            int GetChannelVolumeLevelScalar();
            [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, ref Guid pguidEventContext);
            [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool pbMute);
        }

        private sealed class MatchedSession
        {
            public ISimpleAudioVolume Volume;
            public string TargetName;
            public int Score;
        }

        private static string GetProcessAumid(int pid)
        {
            IntPtr h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
            if (h == IntPtr.Zero) return "";
            try
            {
                uint len = 260;
                var sb = new StringBuilder((int)len);
                if (GetApplicationUserModelId(h, ref len, sb) == 0) return sb.ToString();
            }
            catch { }
            finally { CloseHandle(h); }
            return "";
        }

        private static List<string> ExpandAliases(string raw)
        {
            var tokens = new List<string>();
            if (string.IsNullOrWhiteSpace(raw)) return tokens;
            string low = raw.Trim().ToLowerInvariant();
            tokens.Add(low);
            if (low.EndsWith(".exe")) tokens.Add(low.Substring(0, low.Length - 4));
            if (low.Contains("308046b0af4a39cb") || low.Contains("firefox")) tokens.Add("firefox");
            if (low.Contains("msedge") || low.Contains("microsoftedge") || low.Contains("edge")) tokens.Add("msedge");
            if (low.Contains("chrome")) tokens.Add("chrome");
            if (low.Contains("spotify")) tokens.Add("spotify");
            if (low.Contains("applemusic") || low.Contains("apple music")) tokens.Add("applemusic");
            if (low.Contains("zunemusic")) { tokens.Add("music.ui"); tokens.Add("microsoft.media.player"); }
            if (low.Contains("tidal")) tokens.Add("tidal");
            if (low.Contains("vlc")) tokens.Add("vlc");
            if (low.Contains("brave")) tokens.Add("brave");
            if (low.Contains("opera")) tokens.Add("opera");
            if (low.Contains("foobar")) tokens.Add("foobar2000");
            if (low.Contains("musicbee")) tokens.Add("musicbee");
            if (low.Contains("moodm")) tokens.Add("moodm");
            if (low.Contains("ytmusic") || low.Contains("youtube music")) { tokens.Add("youtube music"); tokens.Add("msedge"); tokens.Add("chrome"); }
            return tokens;
        }

        private static int ScoreSession(string procName, string aumid, string dispName, AudioSessionState state, List<string> wantedTokens)
        {
            int score = 0;
            string p = (procName ?? "").ToLowerInvariant();
            string a = (aumid ?? "").ToLowerInvariant();
            string d = (dispName ?? "").ToLowerInvariant();

            if (wantedTokens.Count == 0)
            {
                return state == AudioSessionState.Active ? 20 : 1;
            }

            foreach (string t in wantedTokens)
            {
                if (string.IsNullOrEmpty(t)) continue;
                if (p == t || a == t) score = Math.Max(score, 100);
                else if (a.Contains(t) || (!string.IsNullOrEmpty(p) && (p.Contains(t) || t.Contains(p))) || (!string.IsNullOrEmpty(d) && d.Contains(t)))
                {
                    score = Math.Max(score, 75);
                }
            }

            if (score > 0 && state == AudioSessionState.Active) score += 25;
            return score;
        }

        private static List<MatchedSession> FindTargetSessions(IMMDevice device, string appId, string appName, out int bestScore)
        {
            bestScore = 0;
            var all = new List<MatchedSession>();
            Guid iidMgr = IID_IAudioSessionManager2;
            object mgrObj;
            if (device.Activate(ref iidMgr, 23, IntPtr.Zero, out mgrObj) != 0 || mgrObj == null) return all;
            var mgr = (IAudioSessionManager2)mgrObj;
            IAudioSessionEnumerator enumerator;
            if (mgr.GetSessionEnumerator(out enumerator) != 0 || enumerator == null) return all;

            var wanted = new List<string>();
            wanted.AddRange(ExpandAliases(appId));
            wanted.AddRange(ExpandAliases(appName));

            int count;
            enumerator.GetCount(out count);
            for (int i = 0; i < count; i++)
            {
                IAudioSessionControl ctrl;
                if (enumerator.GetSession(i, out ctrl) != 0 || ctrl == null) continue;
                var ctrl2 = ctrl as IAudioSessionControl2;
                var vol = ctrl as ISimpleAudioVolume;
                if (ctrl2 == null || vol == null) continue;
                if (ctrl2.IsSystemSoundsSession() == 0) continue;

                AudioSessionState state;
                ctrl2.GetState(out state);
                if (state == AudioSessionState.Expired) continue;

                uint pid;
                ctrl2.GetProcessId(out pid);
                string dispName;
                ctrl2.GetDisplayName(out dispName);
                string procName = "";
                string aumid = "";
                if (pid != 0)
                {
                    try { procName = Process.GetProcessById((int)pid).ProcessName; } catch { }
                    aumid = GetProcessAumid((int)pid);
                }

                int score = ScoreSession(procName, aumid, dispName, state, wanted);
                if (score <= 0 && wanted.Count > 0 && state == AudioSessionState.Active)
                {
                    score = 10; // Fallback active audio stream if AUMID didn't match directly
                }
                if (score > 0)
                {
                    bestScore = Math.Max(bestScore, score);
                    all.Add(new MatchedSession
                    {
                        Volume = vol,
                        TargetName = !string.IsNullOrEmpty(procName) ? procName : (!string.IsNullOrEmpty(dispName) ? dispName : "App"),
                        Score = score
                    });
                }
            }

            if (all.Count == 0) return all;
            int topBand = bestScore >= 75 ? 75 : bestScore;
            var filtered = new List<MatchedSession>();
            foreach (var s in all)
            {
                if (s.Score >= topBand) filtered.Add(s);
            }
            return filtered;
        }

        private static IMMDevice GetDefaultDevice()
        {
            Type t = Type.GetTypeFromCLSID(CLSID_MMDeviceEnumerator);
            var enumerator = (IMMDeviceEnumerator)Activator.CreateInstance(t);
            IMMDevice dev;
            if (enumerator.GetDefaultAudioEndpoint(EDataFlow.eRender, ERole.eMultimedia, out dev) != 0) return null;
            return dev;
        }

        public static Dictionary<string, object> GetVolume(string appId, string appName)
        {
            var dev = GetDefaultDevice();
            if (dev == null) return new Dictionary<string, object> { { "ok", false }, { "error", "No default audio device" } };

            int bestScore;
            var sessions = FindTargetSessions(dev, appId, appName, out bestScore);
            if (sessions.Count > 0)
            {
                float vol;
                bool muted;
                sessions[0].Volume.GetMasterVolume(out vol);
                sessions[0].Volume.GetMute(out muted);
                return new Dictionary<string, object>
                {
                    { "ok", true },
                    { "volume", Math.Round(vol, 3) },
                    { "muted", muted },
                    { "target", sessions[0].TargetName },
                    { "isMaster", false }
                };
            }

            Guid iidEp = IID_IAudioEndpointVolume;
            object epObj;
            if (dev.Activate(ref iidEp, 23, IntPtr.Zero, out epObj) == 0 && epObj != null)
            {
                var ep = (IAudioEndpointVolume)epObj;
                float vol;
                bool muted;
                ep.GetMasterVolumeLevelScalar(out vol);
                ep.GetMute(out muted);
                return new Dictionary<string, object>
                {
                    { "ok", true },
                    { "volume", Math.Round(vol, 3) },
                    { "muted", muted },
                    { "target", "Sistema" },
                    { "isMaster", true }
                };
            }

            return new Dictionary<string, object> { { "ok", false }, { "error", "Unavailable" } };
        }

        public static Dictionary<string, object> SetVolume(float level, string appId, string appName)
        {
            var dev = GetDefaultDevice();
            if (dev == null) return new Dictionary<string, object> { { "ok", false }, { "error", "No default audio device" } };

            Guid ctx = Guid.Empty;
            int bestScore;
            var sessions = FindTargetSessions(dev, appId, appName, out bestScore);
            if (sessions.Count > 0)
            {
                foreach (var s in sessions)
                {
                    s.Volume.SetMasterVolume(level, ref ctx);
                    if (level > 0.001f) s.Volume.SetMute(false, ref ctx);
                }
                return new Dictionary<string, object>
                {
                    { "ok", true },
                    { "volume", Math.Round(level, 3) },
                    { "muted", level <= 0.001f },
                    { "target", sessions[0].TargetName },
                    { "isMaster", false }
                };
            }

            Guid iidEp = IID_IAudioEndpointVolume;
            object epObj;
            if (dev.Activate(ref iidEp, 23, IntPtr.Zero, out epObj) == 0 && epObj != null)
            {
                var ep = (IAudioEndpointVolume)epObj;
                ep.SetMasterVolumeLevelScalar(level, ref ctx);
                if (level > 0.001f) ep.SetMute(false, ref ctx);
                return new Dictionary<string, object>
                {
                    { "ok", true },
                    { "volume", Math.Round(level, 3) },
                    { "muted", level <= 0.001f },
                    { "target", "Sistema" },
                    { "isMaster", true }
                };
            }

            return new Dictionary<string, object> { { "ok", false }, { "error", "Unavailable" } };
        }
    }
}
