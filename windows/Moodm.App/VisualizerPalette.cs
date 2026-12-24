using System.IO;
using Windows.Graphics.Imaging;
using Windows.Storage;
using Windows.UI;
using Microsoft.UI.Xaml.Media.Imaging;
using System.Runtime.InteropServices.WindowsRuntime;

namespace Moodm_App;

internal record VisualizerPalette(Color Primary, Color Secondary, Color Highlight)
{
    public static VisualizerPalette Neutral => new(Color.FromArgb(255, 22, 44, 76), Color.FromArgb(255, 14, 26, 44), Color.FromArgb(255, 142, 172, 195));
    public static async Task<WriteableBitmap?> Fog(string? path)
    {
        if (string.IsNullOrEmpty(path) || !File.Exists(path)) return null;
        try {
            var file = await StorageFile.GetFileFromPathAsync(path);
            using var stream = await file.OpenReadAsync();
            var decoder = await BitmapDecoder.CreateAsync(stream);
            var pixels = (await decoder.GetPixelDataAsync(BitmapPixelFormat.Rgba8, BitmapAlphaMode.Straight,
                new BitmapTransform { ScaledWidth = 16, ScaledHeight = 16 }, ExifOrientationMode.IgnoreExifOrientation, ColorManagementMode.DoNotColorManage)).DetachPixelData();
            var output = await Task.Run(() => {
            var bufferPixels = new byte[96 * 96 * 4];
            for (int y = 0; y < 96; y++) for (int x = 0; x < 96; x++) {
                double r = 0, g = 0, b = 0, weight = 0;
                double sx = x / 6.0, sy = y / 6.0;
                for (int py = 0; py < 16; py++) for (int px = 0; px < 16; px++) {
                    int index = (py * 16 + px) * 4;
                    double factor = Math.Exp(-((px - sx) * (px - sx) + (py - sy) * (py - sy)) / 12) * pixels[index + 3] / 255.0;
                    weight += factor; r += pixels[index] * factor; g += pixels[index + 1] * factor; b += pixels[index + 2] * factor;
                }
                if (weight == 0) continue;
                double distance = Math.Sqrt(Math.Pow((x - 47.5) / 47.5, 2) + Math.Pow((y - 47.5) / 47.5, 2));
                double alpha = Math.Pow(Math.Max(0, 1 - distance), 1.5);
                int at = (y * 96 + x) * 4;
                bufferPixels[at] = (byte)(b / weight * alpha); bufferPixels[at + 1] = (byte)(g / weight * alpha); bufferPixels[at + 2] = (byte)(r / weight * alpha); bufferPixels[at + 3] = (byte)(255 * alpha);
            }
            return bufferPixels;
            });
            var image = new WriteableBitmap(96, 96);
            using var buffer = image.PixelBuffer.AsStream(); await buffer.WriteAsync(output); image.Invalidate(); return image;
        } catch { return null; }
    }
    private static readonly Dictionary<string, VisualizerPalette> Cache = [];
    public static async Task<VisualizerPalette> Load(string? path)
    {
        if (string.IsNullOrEmpty(path) || !File.Exists(path)) return Neutral;
        string key = path + File.GetLastWriteTimeUtc(path).Ticks;
        if (Cache.TryGetValue(key, out var cached)) return cached;
        try {
            var file = await StorageFile.GetFileFromPathAsync(path);
            using var stream = await file.OpenReadAsync();
            var decoder = await BitmapDecoder.CreateAsync(stream);
            var pixels = (await decoder.GetPixelDataAsync(BitmapPixelFormat.Rgba8, BitmapAlphaMode.Straight,
                new BitmapTransform { ScaledWidth = 48, ScaledHeight = 48 }, ExifOrientationMode.IgnoreExifOrientation, ColorManagementMode.DoNotColorManage)).DetachPixelData();
            var buckets = new Dictionary<int, (long R, long G, long B, int Count)>();
            for (int i = 0; i < pixels.Length; i += 4) {
                if (pixels[i + 3] < 128) continue;
                int r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
                if (Math.Max(r, Math.Max(g, b)) < 20) continue;
                int bucket = (r / 32 << 6) | (g / 32 << 3) | b / 32;
                var old = buckets.GetValueOrDefault(bucket);
                buckets[bucket] = (old.R + r, old.G + g, old.B + b, old.Count + 1);
            }
            var colors = buckets.Values.OrderByDescending(x => x.Count).Take(6)
                .Select(x => Color.FromArgb(255, (byte)(x.R / x.Count), (byte)(x.G / x.Count), (byte)(x.B / x.Count))).ToArray();
            if (colors.Length == 0) return Neutral;
            var primary = colors[0];
            var secondary = colors.Length > 1 ? colors[1] : primary;
            var highlight = colors.OrderByDescending(c => c.R + c.G + c.B).First();
            // Preserve rich cover art tones with subtle dark anchoring rather than heavy muddying
            var result = new VisualizerPalette(
                Mix(primary, Color.FromArgb(255, 18, 22, 26), .25),
                Mix(secondary, Color.FromArgb(255, 12, 16, 20), .35),
                Mix(highlight, Color.FromArgb(255, 250, 250, 246), .50));
            if (Cache.Count >= 128) Cache.Clear();
            Cache[key] = result; return result;
        } catch { return Neutral; }
    }
    public static Color Mix(Color a, Color b, double t) => Color.FromArgb(255,
        (byte)(a.R + (b.R - a.R) * t), (byte)(a.G + (b.G - a.G) * t), (byte)(a.B + (b.B - a.B) * t));
}
