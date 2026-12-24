using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Documents;
using Microsoft.UI.Xaml.Media;
using Moodm.Core;
using System.Diagnostics;

namespace Moodm_App;

public sealed partial class MainWindow
{
    private int lyricsOffsetMs = 0;
    private string lyricsViewMode = "Split";
    private ScrollViewer? lyricsScroller;
    private StackPanel? lyricsContainer;
    private readonly List<TextBlock> lyricLineBlocks = [];
    private readonly List<TextBlock> lyricTranslationBlocks = [];
    private readonly List<StackPanel> lyricRowPanels = [];
    private int lastActiveLine = -1;
    private LyricsDocument activeLyricsDoc = LyricsEngine.SampleNightsLyrics;

    private string lastLoadedTrackKey = "";
    private bool isFetchingLyrics = false;
    private string lyricsNotice = "";
    private TextBlock? liveLyricsPositionText;
    private ProgressBar? liveLyricsProgressBar;
    private TextBlock? inlineHomeLyricsBlock;
    private TextBlock? inlineHomeLyricsNext;
    private TextBlock? inlineHomeLyricsTranslation;

    // Translation feature
    private bool showTranslation = false;
    private string detectedLanguage = "es"; // "es" or "en"
    private bool isTranslating = false;
    private readonly Dictionary<string, string> currentTranslations = [];

    // Smooth physics-based tracking scroll target
    private double currentScrollY = 0;
    private double targetScrollY = 0;

    private void OpenLyrics() => Navigate("Letras");

    private void CheckAndFetchLyrics(string? title, string? artist, long durationMs)
    {
        if (string.IsNullOrWhiteSpace(title)) return;
        string key = $"{title}::{artist}";
        if (key == lastLoadedTrackKey) return;
        lastLoadedTrackKey = key;

        _ = LoadLyricsAsync(title, artist ?? "", durationMs);
    }

    private async Task LoadLyricsAsync(string title, string artist, long durationMs)
    {
        string requestKey = $"{title}::{artist}";
        activeLyricsDoc = new LyricsDocument(requestKey, title, artist, durationMs, LyricsSyncType.None, "", Array.Empty<LyricLine>());
        lastActiveLine = -1;
        isFetchingLyrics = true;
        lyricsNotice = $"Buscando letra para «{title}»...";
        currentTranslations.Clear();
        if (route == "Letras") Render();

        try
        {
            var doc = await LyricsService.GetLyricsAsync(title, artist, durationMs);
            if (requestKey != lastLoadedTrackKey) return;
            isFetchingLyrics = false;

            if (doc != null && doc.Lines.Count > 0)
            {
                activeLyricsDoc = doc;
                lyricsNotice = "";
                detectedLanguage = LyricsTranslationService.DetectLanguage(doc.Lines.Select(l => l.Text));
                if (showTranslation)
                {
                    _ = FetchTranslationsAsync();
                }
            }
            else if (doc != null && doc.Instrumental)
            {
                activeLyricsDoc = doc;
                lyricsNotice = "Pista instrumental (sin letra vocal).";
            }
            else
            {
                activeLyricsDoc = new LyricsDocument(
                    TrackId: $"{title}::{artist}",
                    Title: title,
                    Artist: artist,
                    DurationMs: durationMs,
                    SyncType: LyricsSyncType.None,
                    Source: "Sin sincronización disponible",
                    Lines: Array.Empty<LyricLine>(),
                    PlainText: "No se encontró letra sincronizada en LRCLIB para esta pista."
                );
                lyricsNotice = "No se encontró letra sincronizada para esta canción.";
            }
        }
        catch (Exception ex)
        {
            if (requestKey != lastLoadedTrackKey) return;
            isFetchingLyrics = false;
            lyricsNotice = "Error al consultar letra: " + ex.Message;
        }

        if (route == "Letras") Render();
    }

    private async Task FetchTranslationsAsync()
    {
        if (isTranslating || activeLyricsDoc.Lines.Count == 0) return;
        isTranslating = true;

        string fromLang = detectedLanguage;
        var translationDocument = activeLyricsDoc;
        string toLang = fromLang == "es" ? "en" : "es";

        try
        {
            foreach (var line in activeLyricsDoc.Lines)
            {
                if (string.IsNullOrWhiteSpace(line.Text)) continue;
                if (!currentTranslations.ContainsKey(line.Id))
                {
                    string trans = await LyricsTranslationService.TranslateLineAsync(line.Text, fromLang, toLang);
                    if (!ReferenceEquals(translationDocument, activeLyricsDoc)) return;
                    if (!string.IsNullOrWhiteSpace(trans))
                    {
                        currentTranslations[line.Id] = trans;
                    }
                }
            }
        }
        catch { }
        finally
        {
            isTranslating = false;
            if (route == "Letras")
            {
                ApplyTranslationsToUI();
            }
        }
    }

    private void ApplyTranslationsToUI()
    {
        for (int i = 0; i < lyricTranslationBlocks.Count && i < activeLyricsDoc.Lines.Count; i++)
        {
            var line = activeLyricsDoc.Lines[i];
            if (currentTranslations.TryGetValue(line.Id, out var tr) && !string.IsNullOrWhiteSpace(tr))
            {
                lyricTranslationBlocks[i].Text = tr;
                lyricTranslationBlocks[i].Visibility = showTranslation ? Visibility.Visible : Visibility.Collapsed;
            }
            else
            {
                lyricTranslationBlocks[i].Visibility = Visibility.Collapsed;
            }
        }
    }

    private void LyricsView()
    {
        lyricLineBlocks.Clear();
        lyricTranslationBlocks.Clear();
        lyricRowPanels.Clear();
        lastActiveLine = -1;
        currentScrollY = 0;
        targetScrollY = 0;

        var cur = snapshot?.Current;
        var obs = snapshot?.Observed;
        var trackTitle = obs?.Title ?? cur?.Title ?? activeLyricsDoc.Title;
        var artistName = obs?.Artist ?? cur?.Artist ?? activeLyricsDoc.Artist;
        var albumName = obs?.Album ?? cur?.Album ?? activeLyricsDoc.Album ?? "Álbum";
        var artworkPath = obs is not null ? obs.ArtworkPath : cur?.ArtworkPath;
        var durationMs = cur?.DurationMs ?? obs?.DurationMs ?? activeLyricsDoc.DurationMs;

        CheckAndFetchLyrics(trackTitle, artistName, durationMs);

        // Top Navigation Bar (Semi-translucent over the atmospheric background)
        var backBtn = Link("← Volver", () => Navigate("Inicio"));
        var titleInfo = V(2,
            Txt(trackTitle, 18, serif: true),
            Txt(artistName + (string.IsNullOrWhiteSpace(albumName) ? "" : " · " + albumName), 12, "#B0BDC2")
        );

        // Status badge
        var syncBadge = Txt(
            activeLyricsDoc.SyncType == LyricsSyncType.Word ? "Sincronizada (Palabra)" :
            activeLyricsDoc.SyncType == LyricsSyncType.Line ? "Sincronizada (Línea)" :
            activeLyricsDoc.Instrumental ? "Instrumental" :
            isFetchingLyrics ? "Buscando..." : "Texto plano",
            10,
            activeLyricsDoc.SyncType != LyricsSyncType.None ? "#8ACEA3" : "#D7B779"
        );

        // Translation toggle button
        string transLabel = showTranslation
            ? (detectedLanguage == "es" ? "Traducido (ES → EN)" : "Traducido (EN → ES)")
            : (detectedLanguage == "es" ? "Traducción (A Inglés)" : "Traducción (A Español)");

        var transBtn = Btn(transLabel, () => {
            showTranslation = !showTranslation;
            if (showTranslation && currentTranslations.Count == 0)
            {
                _ = FetchTranslationsAsync();
            }
            Render();
        });

        // Offset Calibration Controls
        var offsetControls = H(6,
            Txt("Ajuste:", 11, "#9DA7AB"),
            Btn("−0.1 s", () => { lyricsOffsetMs -= 100; Render(); }),
            Btn("0.0s", () => { lyricsOffsetMs = 0; Render(); }),
            Btn("+0.1 s", () => { lyricsOffsetMs += 100; Render(); })
        );
        if (lyricsOffsetMs != 0) {
            offsetControls.Children.Add(Txt((lyricsOffsetMs > 0 ? "+" : "") + lyricsOffsetMs + "ms", 11, "#8ACEA3"));
        }

        var reloadBtn = Btn("Recargar", () => {
            lastLoadedTrackKey = "";
            CheckAndFetchLyrics(trackTitle, artistName, durationMs);
        });

        var modeBtn = Btn(lyricsViewMode == "Full" ? "Modo Split" : "Pantalla completa", () => {
            lyricsViewMode = lyricsViewMode == "Full" ? "Split" : "Full";
            Render();
        });

        var topBar = V(14, Split(H(14, backBtn, titleInfo), syncBadge), Split(H(8, transBtn, reloadBtn, modeBtn), offsetControls));
        Page.Children.Add(topBar);

        if (isFetchingLyrics)
        {
            var loadingCard = Card(V(16,
                new ProgressRing { IsActive = true, Width = 36, Height = 36, HorizontalAlignment = HorizontalAlignment.Center },
                Txt($"Buscando letra sincronizada para «{trackTitle}»...", 16, serif: true),
                Txt("Consultando catálogo LRCLIB en vivo...", 12, "#9DA7AB")
            ), 32);
            loadingCard.HorizontalAlignment = HorizontalAlignment.Center;
            Page.Children.Add(loadingCard);
            return;
        }

        if (activeLyricsDoc.Instrumental)
        {
            var instView = Card(V(18,
                new FontIcon { Glyph = "\uE93C", FontSize = 36, Foreground = Brush("#9FBAC7"), HorizontalAlignment = HorizontalAlignment.Center },
                Txt("Pista Instrumental", 26, serif: true),
                Txt("Esta pieza no contiene pista vocal o letra registrada.", 14, "#9DA7AB"),
                Artwork(artworkPath, trackTitle, 160)
            ), 36);
            instView.HorizontalAlignment = HorizontalAlignment.Center;
            Page.Children.Add(instView);
            return;
        }

        if (activeLyricsDoc.Lines.Count == 0)
        {
            var emptyCard = Card(V(16,
                new FontIcon { Glyph = "\uE93C", FontSize = 32, Foreground = Brush("#9DA7AB"), HorizontalAlignment = HorizontalAlignment.Center },
                Txt("Letra no disponible", 22, serif: true),
                Txt(string.IsNullOrWhiteSpace(lyricsNotice) ? $"No se encontraron letras sincronizadas para «{trackTitle}» de {artistName}." : lyricsNotice, 13, "#8C9BA2"),
                Btn("Reintentar búsqueda en LRCLIB", () => {
                    lastLoadedTrackKey = "";
                    CheckAndFetchLyrics(trackTitle, artistName, durationMs);
                })
            ), 28);
            emptyCard.HorizontalAlignment = HorizontalAlignment.Center;
            Page.Children.Add(emptyCard);
            return;
        }

        // Layout container for Split vs Full
        var linesStack = V(26);
        linesStack.Padding = new Thickness(32, 120, 32, 260);
        linesStack.HorizontalAlignment = HorizontalAlignment.Stretch;

        for (int i = 0; i < activeLyricsDoc.Lines.Count; i++)
        {
            var line = activeLyricsDoc.Lines[i];
            
            var textBlock = new TextBlock
            {
                Text = line.Text,
                FontSize = Root.ActualWidth > 1400 ? 34 : 28,
                FontWeight = Microsoft.UI.Text.FontWeights.SemiBold,
                Foreground = Brush("#F5F5F2"),
                Opacity = i == 0 ? 1.0 : 0.48,
                TextWrapping = TextWrapping.Wrap,
                Margin = new Thickness(0, 2, 0, 0)
            };

            // Translation subtitle line (Apple Music style)
            string transText = currentTranslations.TryGetValue(line.Id, out var tr) ? tr : "";
            var transBlock = new TextBlock
            {
                Text = transText,
                FontSize = lyricsViewMode == "Full" ? 20 : 15,
                FontWeight = Microsoft.UI.Text.FontWeights.Normal,
                Foreground = Brush("#A7C2CD"),
                Opacity = i == 0 ? 0.85 : 0.15,
                TextWrapping = TextWrapping.Wrap,
                Margin = new Thickness(0, 4, 0, 2),
                Visibility = showTranslation && !string.IsNullOrWhiteSpace(transText) ? Visibility.Visible : Visibility.Collapsed
            };

            // Clean Apple Music typography: zero boxes, zero borders, purely floating text
            var linePanel = V(2, textBlock, transBlock);
            linePanel.Margin = new Thickness(0, 4, 0, 4);
            linePanel.Padding = new Thickness(6, 4, 6, 4);
            linePanel.Background = Brush("#00000000");

            // Click line to seek
            int lineIdx = i;
            linePanel.Tapped += (_, _) => {
                _ = Command("seek:" + line.StartMs);
                ShowNotice("Saltando a " + TimeSpan.FromMilliseconds(line.StartMs).ToString(@"mm\:ss"));
            };

            lyricLineBlocks.Add(textBlock);
            lyricTranslationBlocks.Add(transBlock);
            lyricRowPanels.Add(linePanel);
            linesStack.Children.Add(linePanel);
        }

        lyricsContainer = linesStack;
        lyricsScroller = new ScrollViewer
        {
            Content = linesStack,
            VerticalScrollBarVisibility = ScrollBarVisibility.Hidden,
            HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled,
            Height = Math.Max(300, Root.ActualHeight - 300)
        };

        if (lyricsViewMode == "Split" && Root.ActualWidth >= 1000)
        {
            var splitGrid = new Grid { ColumnSpacing = 24 };
            splitGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(244) });
            splitGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

            var visualizerStack = V(16,
                Artwork(artworkPath, trackTitle, 200),
                Txt(trackTitle, 20, serif: true),
                Txt(artistName, 13, "#B5C1C6"),
                Txt(albumName, 11, "#71848E"),
                Txt(SourceName(cur?.Source ?? obs?.Source ?? "Reproductor"), 11, "#8ACEA3")
            );
            if (showTranslation)
            {
                visualizerStack.Children.Add(Txt(detectedLanguage == "es" ? "Idioma: Español → Traduciendo a Inglés" : "Idioma: Inglés → Traduciendo a Español", 11, "#A4C7D5"));
            }

            var visualizerCard = Card(visualizerStack, 18);

            Grid.SetColumn(visualizerCard, 0);
            Grid.SetColumn(lyricsScroller, 1);
            splitGrid.Children.Add(visualizerCard);
            splitGrid.Children.Add(lyricsScroller);
            Page.Children.Add(splitGrid);
        }
        else
        {
            Page.Children.Add(lyricsScroller);
        }

        // Integrated Bottom Player Bar in Lyrics View
        liveLyricsProgressBar = new ProgressBar
        {
            Minimum = 0,
            Maximum = Math.Max(1, durationMs),
            Value = 0,
            Foreground = dashboardAtmosphere?.Accent ?? Brush("#8ACEA3"),
            Margin = new Thickness(0, 4, 0, 0)
        };
        liveLyricsPositionText = Txt("— / —", 11, "#94A0A6");

        var bottomPlayer = Card(V(10,
            Split(
                H(12,
                    Artwork(artworkPath, trackTitle, 36),
                    V(2, Txt(trackTitle, 13, serif: true), Txt(artistName, 11, "#95A2A7"))
                ),
                H(10,
                    Btn(new FontIcon { Glyph = "\uE892", FontSize = 12 }, () => _ = Command("prev")),
                    Btn(new FontIcon { Glyph = snapshot?.Playback == "Playing" ? "\uE769" : "\uE768", FontSize = 13 }, () => _ = Command("toggle")),
                    Btn(new FontIcon { Glyph = "\uE893", FontSize = 12 }, () => _ = Command("next")),
                    liveLyricsPositionText
                )
            ),
            liveLyricsProgressBar
        ), 14);

        Page.Children.Add(bottomPlayer);

        if (showTranslation && currentTranslations.Count == 0)
        {
            _ = FetchTranslationsAsync();
        }
    }

    private void UpdateInlineLetterTracking(string fullText, double progress)
    {
        if (inlineHomeLyricsBlock == null) return;
        if (string.IsNullOrEmpty(fullText))
        {
            if (inlineHomeLyricsBlock.Inlines.Count > 0 || inlineHomeLyricsBlock.Text != "")
            {
                inlineHomeLyricsBlock.Inlines.Clear();
                inlineHomeLyricsBlock.Text = "";
            }
            return;
        }

        progress = Math.Max(0.0, Math.Min(1.0, progress));
        int charCount = (int)Math.Round(progress * fullText.Length);
        charCount = Math.Max(0, Math.Min(fullText.Length, charCount));

        string active = fullText.Substring(0, charCount);
        string upcoming = fullText.Substring(charCount);

        if (inlineHomeLyricsBlock.Inlines.Count == 2 &&
            inlineHomeLyricsBlock.Inlines[0] is Run r1 &&
            inlineHomeLyricsBlock.Inlines[1] is Run r2)
        {
            if (r1.Text != active) r1.Text = active;
            if (r2.Text != upcoming) r2.Text = upcoming;
        }
        else
        {
            inlineHomeLyricsBlock.Inlines.Clear();
            inlineHomeLyricsBlock.Inlines.Add(new Run
            {
                Text = active,
                Foreground = Brush("#FFFFFF"),
                FontWeight = Microsoft.UI.Text.FontWeights.SemiBold
            });
            inlineHomeLyricsBlock.Inlines.Add(new Run
            {
                Text = upcoming,
                Foreground = Brush("#7C8C94"),
                FontWeight = Microsoft.UI.Text.FontWeights.SemiBold
            });
        }
    }

    private void UpdateActiveLineLetterTracking(int activeIdx, long posMs)
    {
        if (activeIdx < 0 || activeIdx >= activeLyricsDoc.Lines.Count || activeIdx >= lyricLineBlocks.Count)
            return;

        var line = activeLyricsDoc.Lines[activeIdx];
        var block = lyricLineBlocks[activeIdx];
        string fullText = line.Text;
        if (string.IsNullOrEmpty(fullText)) return;

        long start = line.StartMs;
        long end = line.EndMs;
        if (end <= start)
        {
            if (activeIdx + 1 < activeLyricsDoc.Lines.Count)
                end = activeLyricsDoc.Lines[activeIdx + 1].StartMs;
            else
                end = start + 3200;
        }
        if (end <= start) end = start + 1200;

        double progress = 0;
        if (end > start)
        {
            progress = (double)(posMs - start) / (end - start);
            progress = Math.Max(0.0, Math.Min(1.0, progress));
        }

        int charCount = (int)Math.Round(LyricsEngine.HighlightProgress(line, posMs) * fullText.Length);
        charCount = Math.Max(0, Math.Min(fullText.Length, charCount));

        string activePart = fullText.Substring(0, charCount);
        string upcomingPart = fullText.Substring(charCount);

        if (block.Inlines.Count == 2 && block.Inlines[0] is Run r1 && block.Inlines[1] is Run r2)
        {
            if (r1.Text != activePart) r1.Text = activePart;
            if (r2.Text != upcomingPart) r2.Text = upcomingPart;
        }
        else
        {
            block.Inlines.Clear();
            block.Inlines.Add(new Run
            {
                Text = activePart,
                Foreground = Brush("#FFFFFF"),
                FontWeight = Microsoft.UI.Text.FontWeights.Bold
            });
            block.Inlines.Add(new Run
            {
                Text = upcomingPart,
                Foreground = Brush("#73828B"),
                FontWeight = Microsoft.UI.Text.FontWeights.Bold
            });
        }
    }

    private void ResetLineTracking(int lineIdx, bool isPast)
    {
        if (lineIdx < 0 || lineIdx >= lyricLineBlocks.Count || lineIdx >= activeLyricsDoc.Lines.Count) return;
        var block = lyricLineBlocks[lineIdx];
        var line = activeLyricsDoc.Lines[lineIdx];
        var targetBrush = Brush(isPast ? "#D0D8DA" : "#E0E5E6");

        if (block.Inlines.Count == 1 && block.Inlines[0] is Run r)
        {
            if (r.Text != line.Text) r.Text = line.Text;
            r.Foreground = targetBrush;
            r.FontWeight = Microsoft.UI.Text.FontWeights.Normal;
        }
        else
        {
            block.Inlines.Clear();
            block.Inlines.Add(new Run
            {
                Text = line.Text,
                Foreground = targetBrush,
                FontWeight = Microsoft.UI.Text.FontWeights.Normal
            });
        }
    }

    private void UpdateLyricsPositionLive(long posMs)
    {
        // Update Bottom Player in Lyrics View if open
        if (route == "Letras")
        {
            var cur = snapshot?.Current;
            var obs = snapshot?.Observed;
            long duration = cur?.DurationMs ?? obs?.DurationMs ?? activeLyricsDoc.DurationMs;

            if (liveLyricsProgressBar is not null)
            {
                liveLyricsProgressBar.Maximum = Math.Max(1, duration);
                liveLyricsProgressBar.Value = Math.Min(liveLyricsProgressBar.Maximum, posMs);
            }
            if (liveLyricsPositionText is not null)
            {
                liveLyricsPositionText.Text = $"{PositionText(posMs)} / {(duration > 0 ? PositionText(duration) : "—")}";
            }
        }

        // Update Inline Lyrics on Inicio with letter-by-letter sweep
        if (inlineHomeLyricsBlock is not null)
        {
            if (activeLyricsDoc.Lines.Count > 0)
            {
                int activeIdx = LyricsEngine.FindActiveLine(activeLyricsDoc.Lines, posMs);
                if (activeIdx >= 0 && activeIdx < activeLyricsDoc.Lines.Count)
                {
                    var line = activeLyricsDoc.Lines[activeIdx];
                    long start = line.StartMs;
                    long end = line.EndMs <= start ? (activeIdx + 1 < activeLyricsDoc.Lines.Count ? activeLyricsDoc.Lines[activeIdx + 1].StartMs : start + 3500) : line.EndMs;
                    double progress = end > start ? Math.Max(0.0, Math.Min(1.0, (double)(posMs - start) / (end - start))) : 0.0;

                    UpdateInlineLetterTracking(line.Text, LyricsEngine.HighlightProgress(line, posMs));

                    if (inlineHomeLyricsTranslation is not null)
                    {
                        if (currentTranslations.TryGetValue(line.Id, out var tr) && !string.IsNullOrWhiteSpace(tr))
                        {
                            inlineHomeLyricsTranslation.Text = tr;
                            inlineHomeLyricsTranslation.Visibility = Visibility.Visible;
                        }
                        else
                        {
                            inlineHomeLyricsTranslation.Visibility = Visibility.Collapsed;
                        }
                    }

                    if (inlineHomeLyricsNext is not null)
                    {
                        inlineHomeLyricsNext.Text = activeIdx + 1 < activeLyricsDoc.Lines.Count ? activeLyricsDoc.Lines[activeIdx + 1].Text : "";
                    }
                }
                else
                {
                    inlineHomeLyricsBlock.Inlines.Clear();
                    inlineHomeLyricsBlock.Text = activeLyricsDoc.Title;
                    if (inlineHomeLyricsTranslation is not null) inlineHomeLyricsTranslation.Visibility = Visibility.Collapsed;
                }
            }
            else if (activeLyricsDoc.Instrumental)
            {
                inlineHomeLyricsBlock.Inlines.Clear();
                inlineHomeLyricsBlock.Text = "Pista instrumental";
                if (inlineHomeLyricsTranslation is not null) inlineHomeLyricsTranslation.Visibility = Visibility.Collapsed;
                if (inlineHomeLyricsNext is not null) inlineHomeLyricsNext.Text = "";
            }
            else if (isFetchingLyrics)
            {
                inlineHomeLyricsBlock.Inlines.Clear();
                inlineHomeLyricsBlock.Text = "Buscando letra en vivo...";
                if (inlineHomeLyricsTranslation is not null) inlineHomeLyricsTranslation.Visibility = Visibility.Collapsed;
                if (inlineHomeLyricsNext is not null) inlineHomeLyricsNext.Text = "";
            }
        }

        // Update Main Lyrics View Lines and Letter-by-Letter sweep
        if (route != "Letras" || lyricLineBlocks.Count == 0 || lyricsScroller == null) return;

        int active = LyricsEngine.FindActiveLine(activeLyricsDoc.Lines, posMs);

        // Continuous smooth transition update (Apple Music style)
        if (active != lastActiveLine)
        {
            int prev = lastActiveLine;
            lastActiveLine = active;

            if (prev >= 0 && prev < lyricLineBlocks.Count)
            {
                ResetLineTracking(prev, prev < active);
            }

            for (int i = 0; i < lyricLineBlocks.Count; i++)
            {
                double op = LyricsEngine.GetLineOpacity(i, active);
                lyricLineBlocks[i].Opacity = op;

                if (i != active)
                {
                    ResetLineTracking(i, i < active);
                }

                if (i < lyricTranslationBlocks.Count)
                {
                    lyricTranslationBlocks[i].Opacity = i == active ? 0.88 : (op * 0.7);
                }
            }

            if (active >= 0 && active < lyricRowPanels.Count)
            {
                try
                {
                    var targetPanel = lyricRowPanels[active];
                    var transform = targetPanel.TransformToVisual(lyricsScroller.Content as UIElement);
                    var point = transform.TransformPoint(new Windows.Foundation.Point(0, 0));
                    targetScrollY = Math.Max(0, point.Y - lyricsScroller.ActualHeight * .38);
                }
                catch { }
            }
        }

        // Letter-by-letter karaoke tracking sweep on the active line
        if (active >= 0 && active < lyricLineBlocks.Count)
        {
            UpdateActiveLineLetterTracking(active, posMs);
        }

        // Smooth spring/lerp tracking scroll towards target
        if (Math.Abs(currentScrollY - targetScrollY) > 1.0)
        {
            currentScrollY += (targetScrollY - currentScrollY) * 0.18;
            lyricsScroller.ChangeView(null, currentScrollY, null, disableAnimation: true);
        }
    }
}
