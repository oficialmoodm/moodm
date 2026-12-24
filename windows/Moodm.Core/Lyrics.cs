using System.Text.RegularExpressions;
using System.Text.Json;
using System.Net.Http;

namespace Moodm.Core;

public enum LyricsSyncType { None, Line, Word }

public record LyricWord(string Text, long StartMs, long EndMs);

public record LyricLine(string Id, long StartMs, long EndMs, string Text, IReadOnlyList<LyricWord>? Words = null)
{
    public string? Translation { get; init; }
}

public record LyricsDocument(
    string TrackId,
    string Title,
    string Artist,
    long DurationMs,
    LyricsSyncType SyncType,
    string Source,
    IReadOnlyList<LyricLine> Lines,
    bool Instrumental = false,
    string? Album = null,
    string? PlainText = null
);

public static class LyricsEngine
{
    public static double HighlightProgress(LyricLine line, long positionMs)
    {
        if (positionMs < line.StartMs || line.Text.Length == 0) return 0;
        // A line-timed source cannot reliably identify individual syllables.
        if (line.Words is not { Count: > 0 }) return 1;
        int cursor = 0; double highlighted = 0;
        foreach (var word in line.Words) {
            int start = line.Text.IndexOf(word.Text, cursor, StringComparison.Ordinal);
            if (start < 0) continue;
            if (positionMs < word.StartMs) break;
            highlighted = start + word.Text.Length * GetWordProgress(word, positionMs);
            cursor = start + word.Text.Length;
        }
        return Math.Clamp(highlighted / line.Text.Length, 0, 1);
    }
    public static int FindActiveLine(IReadOnlyList<LyricLine> lines, long positionMs)
    {
        if (lines == null || lines.Count == 0) return -1;
        int low = 0;
        int high = lines.Count - 1;
        int result = -1;

        while (low <= high)
        {
            int mid = (low + high) / 2;
            var line = lines[mid];
            if (line.StartMs <= positionMs)
            {
                result = mid;
                low = mid + 1;
            }
            else
            {
                high = mid - 1;
            }
        }

        if (result >= 0)
        {
            var cur = lines[result];
            if (positionMs > cur.EndMs && result == lines.Count - 1 && positionMs > cur.EndMs + 4000)
            {
                return -1;
            }
        }

        return result;
    }

    public static int FindActiveWord(IReadOnlyList<LyricWord>? words, long positionMs)
    {
        if (words == null || words.Count == 0) return -1;
        for (int i = 0; i < words.Count; i++)
        {
            if (positionMs >= words[i].StartMs && positionMs < words[i].EndMs)
            {
                return i;
            }
        }
        return -1;
    }

    public static double GetWordProgress(LyricWord word, long positionMs)
    {
        if (positionMs <= word.StartMs) return 0.0;
        if (positionMs >= word.EndMs) return 1.0;
        long dur = word.EndMs - word.StartMs;
        if (dur <= 0) return 1.0;
        return Math.Max(0.0, Math.Min(1.0, (double)(positionMs - word.StartMs) / dur));
    }

    public static double GetLineOpacity(int lineIndex, int activeIndex)
    {
        if (activeIndex < 0) return 0.25;
        int dist = Math.Abs(lineIndex - activeIndex);
        return dist switch
        {
            0 => 1.0,
            1 => 0.64,
            2 => 0.48,
            3 => 0.34,
            _ => 0.24
        };
    }

    public static IReadOnlyList<LyricLine> ParseLrc(string lrcText, long durationMs = 240000)
    {
        if (string.IsNullOrWhiteSpace(lrcText)) return Array.Empty<LyricLine>();
        var lines = lrcText.Split(new[] { "\r\n", "\r", "\n" }, StringSplitOptions.RemoveEmptyEntries);
        var raw = new List<(long startMs, string text)>();

        var lineRegex = new Regex(@"^\[(\d{2}):(\d{2})(?:\.(\d{2,3}))?\](.*)$");
        foreach (var l in lines)
        {
            var match = lineRegex.Match(l.Trim());
            if (match.Success)
            {
                int min = int.Parse(match.Groups[1].Value);
                int sec = int.Parse(match.Groups[2].Value);
                int ms = 0;
                if (match.Groups[3].Success)
                {
                    string msStr = match.Groups[3].Value;
                    ms = msStr.Length == 2 ? int.Parse(msStr) * 10 : int.Parse(msStr);
                }
                long totalMs = min * 60000 + sec * 1000 + ms;
                raw.Add((totalMs, match.Groups[4].Value.Trim()));
            }
        }

        raw.Sort((a, b) => a.startMs.CompareTo(b.startMs));
        var result = new List<LyricLine>();

        for (int i = 0; i < raw.Count; i++)
        {
            var cur = raw[i];
            long nextStart = i < raw.Count - 1 ? raw[i + 1].startMs : durationMs;
            long estimatedSingingDuration = Math.Clamp((long)(cur.text.Length * 125), 1800, 6500);
            long endMs = (nextStart > cur.startMs) 
                ? Math.Min(nextStart, cur.startMs + estimatedSingingDuration) 
                : (cur.startMs + estimatedSingingDuration);
            if (endMs <= cur.startMs) endMs = cur.startMs + 2000;

            // Check if there are word tags like <00:21.45> word
            var wordRegex = new Regex(@"<(\d{2}:\d{2}(?:\.\d{2,3})?)>\s*([^<]+)");
            var wordMatches = wordRegex.Matches(cur.text);

            if (wordMatches.Count > 0)
            {
                var words = new List<LyricWord>();
                var fullTextParts = new List<string>();

                for (int w = 0; w < wordMatches.Count; w++)
                {
                    var wm = wordMatches[w];
                    long wStart = ParseTimestamp(wm.Groups[1].Value);
                    string wText = wm.Groups[2].Value.Trim();
                    long nextWordStart = w < wordMatches.Count - 1 ? ParseTimestamp(wordMatches[w + 1].Groups[1].Value) : endMs;
                    long wEnd = Math.Max(wStart + 200, nextWordStart);

                    words.Add(new LyricWord(wText, wStart, wEnd));
                    fullTextParts.Add(wText);
                }

                result.Add(new LyricLine($"line-{i}", cur.startMs, endMs, string.Join(" ", fullTextParts), words));
            }
            else
            {
                string clean = Regex.Replace(cur.text, @"<[^>]+>", "").Trim();
                if (!string.IsNullOrEmpty(clean))
                {
                    result.Add(new LyricLine($"line-{i}", cur.startMs, endMs, clean));
                }
            }
        }

        return result;
    }

    private static long ParseTimestamp(string ts)
    {
        var match = Regex.Match(ts, @"(\d{2}):(\d{2})(?:\.(\d{2,3}))?");
        if (!match.Success) return 0;
        int min = int.Parse(match.Groups[1].Value);
        int sec = int.Parse(match.Groups[2].Value);
        int ms = 0;
        if (match.Groups[3].Success)
        {
            string msStr = match.Groups[3].Value;
            ms = msStr.Length == 2 ? int.Parse(msStr) * 10 : int.Parse(msStr);
        }
        return min * 60000 + sec * 1000 + ms;
    }

    public static readonly LyricsDocument SampleNightsLyrics = new(
        TrackId: "frank-ocean-nights",
        Title: "Nights",
        Artist: "Frank Ocean",
        DurationMs: 307000,
        SyncType: LyricsSyncType.Word,
        Source: "Moodm Sync Engine",
        Album: "Blonde",
        Lines: new List<LyricLine>
        {
            new("l1", 14200, 18100, "Round the city, round the clock", new List<LyricWord> {
                new("Round", 14200, 14600), new("the", 14600, 14900), new("city,", 14900, 15600),
                new("round", 16100, 16700), new("the", 16700, 17100), new("clock", 17100, 18100)
            }),
            new("l2", 18300, 21200, "Everybody needs you", new List<LyricWord> {
                new("Everybody", 18300, 19400), new("needs", 19400, 20100), new("you", 20100, 21200)
            }),
            new("l3", 21450, 24700, "I thought I saw you somewhere", new List<LyricWord> {
                new("I", 21450, 21710), new("thought", 21710, 22030), new("I", 22030, 22210),
                new("saw", 22210, 22520), new("you", 22520, 23100), new("somewhere", 23200, 24700)
            }),
            new("l4", 24900, 28400, "But I was only looking at myself", new List<LyricWord> {
                new("But", 24900, 25200), new("I", 25200, 25450), new("was", 25450, 25800),
                new("only", 25800, 26400), new("looking", 26400, 27100), new("at", 27100, 27400), new("myself", 27400, 28400)
            }),
            new("l5", 28800, 33200, "And every little thing keeps pulling me back", new List<LyricWord> {
                new("And", 28800, 29100), new("every", 29100, 29600), new("little", 29600, 30100),
                new("thing", 30100, 30600), new("keeps", 30600, 31200), new("pulling", 31200, 31900),
                new("me", 31900, 32300), new("back", 32300, 33200)
            }),
            new("l6", 33600, 37800, "No sleep in my mind, just you on repeat", new List<LyricWord> {
                new("No", 33600, 34100), new("sleep", 34100, 34600), new("in", 34600, 34900),
                new("my", 34900, 35300), new("mind,", 35300, 36000), new("just", 36200, 36600),
                new("you", 36600, 37100), new("on", 37100, 37400), new("repeat", 37400, 37800)
            })
        }
    );
}

public static class LyricsService
{
    private static readonly HttpClient httpClient = new() { Timeout = TimeSpan.FromSeconds(6) };
    private static readonly Dictionary<string, LyricsDocument> memoryCache = new(StringComparer.OrdinalIgnoreCase);

    public static string CleanArtist(string raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return "";
        int dashIdx = raw.IndexOf(" — ", StringComparison.Ordinal);
        if (dashIdx > 0) raw = raw.Substring(0, dashIdx).Trim();
        int slashIdx = raw.IndexOf(" / ", StringComparison.Ordinal);
        if (slashIdx > 0) raw = raw.Substring(0, slashIdx).Trim();
        return raw.Trim();
    }

    public static string CleanTitle(string raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return "";
        string clean = Regex.Replace(raw, @"\s*[\(\[](feat\.|featuring|remaster|with).*?[\)\]]", "", RegexOptions.IgnoreCase);
        clean = Regex.Replace(clean, @"\s*-\s*(remaster|bonus track|single version).*", "", RegexOptions.IgnoreCase);
        return clean.Trim();
    }

    public static async Task<LyricsDocument?> GetLyricsAsync(string title, string artist, long durationMs = 0)
    {
        if (string.IsNullOrWhiteSpace(title)) return null;
        string key = $"{title}::{artist}";
        lock (memoryCache)
        {
            if (memoryCache.TryGetValue(key, out var cached)) return cached;
        }

        string cleanA = CleanArtist(artist);
        string cleanT = CleanTitle(title);

        var doc = await QueryDirectAsync(cleanT, cleanA, durationMs)
               ?? await QueryDirectAsync(title, artist, durationMs)
               ?? await SearchAsync(cleanT, cleanA, durationMs)
               ?? await SearchAsync(title, artist, durationMs);

        if (doc != null)
        {
            lock (memoryCache) { memoryCache[key] = doc; }
            return doc;
        }

        return null;
    }

    private static async Task<LyricsDocument?> QueryDirectAsync(string track, string artist, long durationMs)
    {
        try
        {
            string durParam = durationMs > 0 ? $"&duration={durationMs / 1000}" : "";
            string url = $"https://lrclib.net/api/get?track_name={Uri.EscapeDataString(track)}&artist_name={Uri.EscapeDataString(artist)}{durParam}";
            using var req = new HttpRequestMessage(HttpMethod.Get, url);
            req.Headers.Add("User-Agent", "Moodm-Lyrics/1.0");
            using var resp = await httpClient.SendAsync(req);
            if (!resp.IsSuccessStatusCode) return null;
            string json = await resp.Content.ReadAsStringAsync();
            return ParseLrcLibResponse(json, track, artist, durationMs);
        }
        catch { return null; }
    }

    private static async Task<LyricsDocument?> SearchAsync(string track, string artist, long durationMs)
    {
        try
        {
            string q = Uri.EscapeDataString($"{track} {artist}".Trim());
            string url = $"https://lrclib.net/api/search?q={q}";
            using var req = new HttpRequestMessage(HttpMethod.Get, url);
            req.Headers.Add("User-Agent", "Moodm-Lyrics/1.0");
            using var resp = await httpClient.SendAsync(req);
            if (!resp.IsSuccessStatusCode) return null;
            string json = await resp.Content.ReadAsStringAsync();
            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.ValueKind != JsonValueKind.Array || doc.RootElement.GetArrayLength() == 0) return null;

            foreach (var item in doc.RootElement.EnumerateArray())
            {
                if (item.TryGetProperty("syncedLyrics", out var syn) && syn.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(syn.GetString()))
                {
                    return ParseLrcLibElement(item, track, artist, durationMs);
                }
            }
            return ParseLrcLibElement(doc.RootElement[0], track, artist, durationMs);
        }
        catch { return null; }
    }

    private static LyricsDocument? ParseLrcLibResponse(string json, string fallbackTrack, string fallbackArtist, long durationMs)
    {
        using var doc = JsonDocument.Parse(json);
        return ParseLrcLibElement(doc.RootElement, fallbackTrack, fallbackArtist, durationMs);
    }

    private static LyricsDocument? ParseLrcLibElement(JsonElement el, string fallbackTrack, string fallbackArtist, long durationMs)
    {
        bool instrumental = el.TryGetProperty("instrumental", out var instProp) && instProp.GetBoolean();
        string trackName = el.TryGetProperty("trackName", out var tn) && tn.ValueKind == JsonValueKind.String ? tn.GetString() ?? fallbackTrack : fallbackTrack;
        string artistName = el.TryGetProperty("artistName", out var an) && an.ValueKind == JsonValueKind.String ? an.GetString() ?? fallbackArtist : fallbackArtist;
        string? albumName = el.TryGetProperty("albumName", out var alb) && alb.ValueKind == JsonValueKind.String ? alb.GetString() : null;
        string? synced = el.TryGetProperty("syncedLyrics", out var syn) && syn.ValueKind == JsonValueKind.String ? syn.GetString() : null;
        string? plain = el.TryGetProperty("plainLyrics", out var pl) && pl.ValueKind == JsonValueKind.String ? pl.GetString() : null;

        if (instrumental)
        {
            return new LyricsDocument(
                TrackId: $"{trackName}::{artistName}",
                Title: trackName,
                Artist: artistName,
                DurationMs: durationMs,
                SyncType: LyricsSyncType.None,
                Source: "LRCLIB",
                Lines: Array.Empty<LyricLine>(),
                Instrumental: true,
                Album: albumName
            );
        }

        if (!string.IsNullOrWhiteSpace(synced))
        {
            var lines = LyricsEngine.ParseLrc(synced, durationMs > 0 ? durationMs : 240000);
            return new LyricsDocument(
                TrackId: $"{trackName}::{artistName}",
                Title: trackName,
                Artist: artistName,
                DurationMs: durationMs,
                SyncType: lines.Any(l => l.Words != null && l.Words.Count > 0) ? LyricsSyncType.Word : LyricsSyncType.Line,
                Source: "LRCLIB",
                Lines: lines,
                Album: albumName,
                PlainText: plain
            );
        }

        if (!string.IsNullOrWhiteSpace(plain))
        {
            var rawLines = plain.Split(new[] { "\r\n", "\r", "\n" }, StringSplitOptions.RemoveEmptyEntries);
            var lines = new List<LyricLine>();
            long stepMs = durationMs > 0 && rawLines.Length > 0 ? durationMs / rawLines.Length : 4000;
            for (int i = 0; i < rawLines.Length; i++)
            {
                long start = i * stepMs;
                lines.Add(new LyricLine($"plain-{i}", start, start + stepMs, rawLines[i].Trim()));
            }
            return new LyricsDocument(
                TrackId: $"{trackName}::{artistName}",
                Title: trackName,
                Artist: artistName,
                DurationMs: durationMs,
                SyncType: LyricsSyncType.None,
                Source: "LRCLIB (Texto plano)",
                Lines: lines,
                Album: albumName,
                PlainText: plain
            );
        }

        return null;
    }
}

public static class LyricsTranslationService
{
    private static readonly HttpClient client = new() { Timeout = TimeSpan.FromSeconds(5) };
    private static readonly Dictionary<string, string> translationCache = new(StringComparer.OrdinalIgnoreCase);

    public static string DetectLanguage(IEnumerable<string> sampleTexts)
    {
        int spanishHints = 0;
        int englishHints = 0;

        string[] esWords = ["que", "de", "la", "el", "en", "y", "a", "los", "se", "del", "las", "por", "un", "para", "con", "no", "una", "su", "al", "lo", "como", "más", "pero", "sus", "le", "ya", "o", "fue", "este", "ha", "sí", "porque", "esta", "son", "entre", "está", "cuando", "muy", "sin", "sobre", "ser", "tiene", "también", "me", "hasta", "hay", "donde", "yo", "te", "ti", "tu", "mi", "pa", "to", "ta", "mami", "bebé", "vamos"];
        string[] enWords = ["the", "be", "to", "of", "and", "a", "in", "that", "have", "i", "it", "for", "not", "on", "with", "he", "as", "you", "do", "at", "this", "but", "his", "by", "from", "they", "we", "say", "her", "she", "or", "an", "will", "my", "one", "all", "would", "there", "their", "what", "so", "up", "out", "if", "about", "who", "get", "which", "go", "me", "when", "make", "can", "like", "time", "no", "just", "him", "know", "take", "people", "into", "year", "your", "good", "some", "could", "them", "see", "other", "than", "then", "now", "look", "only", "come", "its", "over", "think", "also", "back", "after", "use", "two", "how", "our", "work", "first", "well", "way", "even", "new", "want", "because", "any", "these", "give", "day", "most", "us"];

        var esSet = new HashSet<string>(esWords, StringComparer.OrdinalIgnoreCase);
        var enSet = new HashSet<string>(enWords, StringComparer.OrdinalIgnoreCase);

        foreach (var text in sampleTexts.Take(12))
        {
            var words = Regex.Matches(text, @"\b[\p{L}']+\b").Select(m => m.Value.ToLowerInvariant());
            foreach (var w in words)
            {
                if (esSet.Contains(w)) spanishHints++;
                if (enSet.Contains(w)) englishHints++;
            }
        }

        return spanishHints >= englishHints ? "es" : "en";
    }

    public static async Task<string> TranslateLineAsync(string text, string fromLang, string toLang)
    {
        if (string.IsNullOrWhiteSpace(text)) return "";
        string trimmed = text.Trim();
        string key = $"{fromLang}->{toLang}::{trimmed}";
        lock (translationCache)
        {
            if (translationCache.TryGetValue(key, out var cached)) return cached;
        }

        try
        {
            string url = $"https://api.mymemory.translated.net/get?q={Uri.EscapeDataString(trimmed)}&langpair={fromLang}|{toLang}";
            using var req = new HttpRequestMessage(HttpMethod.Get, url);
            req.Headers.Add("User-Agent", "Moodm-Lyrics/1.0");
            using var resp = await client.SendAsync(req);
            if (resp.IsSuccessStatusCode)
            {
                string json = await resp.Content.ReadAsStringAsync();
                using var doc = JsonDocument.Parse(json);
                if (doc.RootElement.TryGetProperty("responseData", out var respData) &&
                    respData.TryGetProperty("translatedText", out var transEl))
                {
                    string result = transEl.GetString()?.Trim() ?? "";
                    if (!string.IsNullOrWhiteSpace(result) && !result.StartsWith("MYMEMORY WARNING", StringComparison.OrdinalIgnoreCase))
                    {
                        lock (translationCache) { translationCache[key] = result; }
                        return result;
                    }
                }
            }
        }
        catch { }

        return "";
    }
}

