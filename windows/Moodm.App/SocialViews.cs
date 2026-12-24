using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Imaging;
using Polygon = Microsoft.UI.Xaml.Shapes.Polygon;
using Microsoft.UI.Xaml.Input;
using Moodm.Core;
using System.IO;
using System.Text.Json;
using System.Net.Http;
using Windows.UI;

namespace Moodm_App;

public sealed partial class MainWindow
{
    private sealed record SocialIdentity(
        string Username = "",
        string Bio = "",
        string Country = "",
        string BannerPath = "",
        string AccentColor = "#8ACEA3",
        string TitleBadge = "Melómano",
        string FavoriteGenre = ""
    );
    private SocialIdentity identity = new();
    private ProfilePrivacy socialPrivacy = new();
    private string profileTab = "Resumen";
    private string medalFilter = "Todas";
    private string SocialIdentityFile => Path.Combine(DataRoot, "social-identity.json");
    private string SocialPrivacyFile => Path.Combine(DataRoot, "social-privacy.json");

    private void LoadSocialPreferences()
    {
        try { if (File.Exists(SocialIdentityFile)) identity = JsonSerializer.Deserialize<SocialIdentity>(File.ReadAllText(SocialIdentityFile)) ?? new(); } catch { }
        try { if (File.Exists(SocialPrivacyFile)) socialPrivacy = JsonSerializer.Deserialize<ProfilePrivacy>(File.ReadAllText(SocialPrivacyFile)) ?? new(); } catch { }
    }

    private void SaveSocialPreferences()
    {
        try {
            Directory.CreateDirectory(DataRoot);
            File.WriteAllText(SocialIdentityFile + ".tmp", JsonSerializer.Serialize(identity));
            File.Move(SocialIdentityFile + ".tmp", SocialIdentityFile, true);
            File.WriteAllText(SocialPrivacyFile + ".tmp", JsonSerializer.Serialize(socialPrivacy));
            File.Move(SocialPrivacyFile + ".tmp", SocialPrivacyFile, true);
            Render();
        } catch { ShowNotice("No se pudieron guardar las preferencias del perfil."); }
    }

    private void ProfileView()
    {
        var rows = AllRows.Where(s => s.EndedAt.HasValue).ToArray();
        var tracks = LibraryAnalytics.Group(rows, "Canciones");
        var artists = LibraryAnalytics.Group(rows, "Artistas");
        var albums = LibraryAnalytics.Group(rows, "Álbumes");
        var genres = LibraryAnalytics.Genres(rows);
        var genreReport = GenreAnalytics.Compute(rows);
        var name = string.IsNullOrWhiteSpace(localName) ? "Tu perfil" : localName;
        var handle = string.IsNullOrWhiteSpace(identity.Username) ? "@sin_nombre" : "@" + identity.Username;
        var accent = string.IsNullOrWhiteSpace(identity.AccentColor) ? "#8ACEA3" : identity.AccentColor;
        var bannerFile = !string.IsNullOrWhiteSpace(bannerImagePath) && File.Exists(bannerImagePath)
            ? bannerImagePath
            : (!string.IsNullOrWhiteSpace(identity.BannerPath) && File.Exists(identity.BannerPath) ? identity.BannerPath : null);

        // Header Banner Container
        var bannerBox = new Grid { Height = 148, CornerRadius = new CornerRadius(10, 10, 0, 0) };
        if (bannerFile is not null) {
            bannerBox.Children.Add(new Image { Source = new BitmapImage(new Uri(bannerFile)), Stretch = Stretch.UniformToFill });
        } else {
            bannerBox.Background = new LinearGradientBrush {
                StartPoint = new Windows.Foundation.Point(0, 0),
                EndPoint = new Windows.Foundation.Point(1, 1),
                GradientStops = {
                    new GradientStop { Color = ColorOf("#0B1820"), Offset = 0 },
                    new GradientStop { Color = ColorOf(accent), Offset = 0.5 },
                    new GradientStop { Color = ColorOf("#141A1C"), Offset = 1 }
                }
            };
        }
        // Gradient fog overlay for deep aesthetic contrast
        bannerBox.Children.Add(new Border {
            Background = new LinearGradientBrush {
                StartPoint = new Windows.Foundation.Point(0, 0),
                EndPoint = new Windows.Foundation.Point(0, 1),
                GradientStops = {
                    new GradientStop { Color = Color.FromArgb(30, 0, 0, 0), Offset = 0 },
                    new GradientStop { Color = Color.FromArgb(210, 10, 14, 16), Offset = 1 }
                }
            }
        });

        // Rounded Avatar with luminous accent border
        var avatarBorder = new Border {
            Width = 96, Height = 96, CornerRadius = new CornerRadius(48),
            BorderThickness = new Thickness(3), BorderBrush = Brush(accent),
            Margin = new Thickness(0, -48, 0, 0),
            Child = Artwork(profileImagePath, "Foto de perfil", 90, true)
        };

        var titleBadgeText = string.IsNullOrWhiteSpace(identity.TitleBadge) ? genreReport.Archetype : identity.TitleBadge;
        var titlePill = new Border {
            Background = Brush("#1C282C"),
            BorderBrush = Brush(accent),
            BorderThickness = new Thickness(1),
            CornerRadius = new CornerRadius(12),
            Padding = new Thickness(9, 2, 9, 2),
            Child = Txt(titleBadgeText, 11, accent)
        };

        var headerInfo = V(5,
            H(10, Txt(name, 28, serif: true), titlePill),
            H(12,
                Txt(handle, 13, "#9FBAC7"),
                Txt(string.IsNullOrWhiteSpace(identity.Country) ? "Local (este PC)" : identity.Country, 12, "#8799A1"),
                Txt(string.IsNullOrWhiteSpace(identity.FavoriteGenre) ? genreReport.DominantGenre : identity.FavoriteGenre, 12, "#A4C7D5")
            ),
            Txt(string.IsNullOrWhiteSpace(identity.Bio) ? "Personaliza tu biografía, banner, insignias y tema desde «Editar perfil»." : identity.Bio, 13, "#BBC7CD")
        );

        var actions = H(10,
            Btn("Editar perfil", () => { settingsTab = "Perfil"; Navigate("Configuración"); }),
            Btn("Vista pública", ShowPublicPreview)
        );

        var profileCard = new Border {
            CornerRadius = new CornerRadius(10),
            BorderThickness = new Thickness(1),
            BorderBrush = Brush("#233136"),
            Background = Brush("#101719"),
            Child = V(0,
                bannerBox,
                new Grid {
                    Padding = new Thickness(20, 0, 20, 20),
                    Children = {
                        V(12,
                            Split(avatarBorder, actions),
                            headerInfo
                        )
                    }
                }
            )
        };
        Page.Children.Add(profileCard);

        var metrics = Columns(Metric("Tiempo escuchado", Duration(rows.Sum(s => s.ListenedMs))), Metric("Canciones", tracks.Count.ToString()), Metric("Artistas", artists.Count.ToString()), Metric("Álbumes", albums.Count.ToString())); metrics.ColumnSpacing = 9; Page.Children.Add(metrics);
        Page.Children.Add(Tabs(["Resumen", "Música", "Estadísticas", "Favoritos", "Medallas", "Actividad"], profileTab, t => { profileTab = t; Render(); }));
        if (profileTab == "Medallas") { AchievementView(rows); return; }
        if (profileTab == "Actividad") { Page.Children.Add(Empty("Tu actividad social aún no está conectada.", "Las escuchas privadas permanecen en Actividad. Aquí aparecerán solo los hitos que decidas compartir.")); return; }
        if (profileTab == "Estadísticas") {
            Page.Children.Add(Card(V(14,
                Split(Txt("Tu música en números", 22, serif: true),
                    new Border { Background = Brush("#1B2A22"), CornerRadius = new CornerRadius(10), Padding = new Thickness(8, 3, 8, 3), Child = Txt(genreReport.Archetype, 11, "#8ACEA3") }),
                Txt(genreReport.ArchetypeDescription, 12, "#9DA7AB"),
                H(8,
                    MetricPill("Diversidad", $"{genreReport.DiversityScore * 100:0}%", "#38BDF8"),
                    MetricPill("Dominante", genreReport.DominantGenre, "#FBBF24"),
                    MetricPill("Variedad", $"{genreReport.TotalUniqueGenres} géneros", "#A855F7")),
                Rankings(genreReport.TopGenres.Select(g => (g.Name, g.ListenedMs)))
            )));
            return;
        }
        if (profileTab == "Favoritos") { var fav = tracks.Where(g => library.Favorites.Contains(g.Id)).ToArray(); Page.Children.Add(Card(V(12, Txt("Elegidas por ti", 22, serif: true), Txt("Tus favoritas manuales son distintas de tus canciones más escuchadas.", 12, "#9DA7AB"), MusicList(fav, "Canciones")))); return; }
        Page.Children.Add(Columns(Card(V(12, Txt("Artistas principales", 20, serif: true), MusicList(artists.Take(5), "Artistas"))), Card(V(12, Txt("Álbumes principales", 20, serif: true), MusicList(albums.Take(5), "Álbumes")))));
        Page.Children.Add(Columns(Card(V(12, Txt("Canciones principales", 20, serif: true), MusicList(tracks.Take(5), "Canciones"))), Card(V(12, Txt("Tus géneros", 20, serif: true), Rankings(genres.Select(g => (g.Name, g.ListenedMs)))))));
        if (profileTab == "Resumen") Page.Children.Add(Card(V(10, Txt("Medallas destacadas", 20, serif: true), Txt(string.Join("   ·   ", Achievements.Evaluate(rows).Where(a => a.Unlocked).Take(3).Select(a => a.Name).DefaultIfEmpty("Tu primera medalla llegará con 2 horas de escucha.")), 13), Link("Ver colección →", () => { profileTab = "Medallas"; Render(); }))));
    }

    private UIElement MusicList(IEnumerable<MusicGroup> groups, string kind)
    {
        var list = V(9); var count = 0;
        foreach (var g in groups) { count++; list.Children.Add(Split(H(10, Artwork(g.ArtworkPath, g.Name, 34), V(2, Link(g.Name, () => OpenDetail(g, kind)), Txt(g.Artist, 11, "#8D9CA2"))), Txt(Duration(g.ListenedMs), 11, "#9DA7AB"))); }
        if (count == 0) list.Children.Add(Txt("Todavía no hay datos en esta sección.", 12, "#9DA7AB"));
        return list;
    }

    private void AchievementView(IEnumerable<ListeningSession> rows)
    {
        var all = Achievements.Evaluate(rows).ToArray();
        var unlockedCount = all.Count(a => a.Unlocked);
        Page.Children.Add(Split(
            Txt($"{unlockedCount} de {all.Length} medallas desbloqueadas · calculadas matemáticamente desde tu historial local", 13, "#9DA7AB"),
            H(6,
                new Border { Background = Brush("#241A10"), BorderBrush = Brush("#CD7F32"), BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(10), Padding = new Thickness(7, 2, 7, 2), Child = Txt("Bronce", 10, "#CD7F32") },
                new Border { Background = Brush("#1D252B"), BorderBrush = Brush("#CBD5E1"), BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(10), Padding = new Thickness(7, 2, 7, 2), Child = Txt("Plata", 10, "#CBD5E1") },
                new Border { Background = Brush("#2B230D"), BorderBrush = Brush("#FBBF24"), BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(10), Padding = new Thickness(7, 2, 7, 2), Child = Txt("Oro", 10, "#FBBF24") },
                new Border { Background = Brush("#10232B"), BorderBrush = Brush("#38BDF8"), BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(10), Padding = new Thickness(7, 2, 7, 2), Child = Txt("Platino", 10, "#38BDF8") },
                new Border { Background = Brush("#24142B"), BorderBrush = Brush("#A855F7"), BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(10), Padding = new Thickness(7, 2, 7, 2), Child = Txt("Diamante", 10, "#A855F7") }
            )
        ));

        // Filter tabs
        Page.Children.Add(Tabs(["Todas", "Desbloqueadas", "En progreso", "Diamante", "Platino", "Oro", "Plata", "Bronce"], medalFilter, f => { medalFilter = f; Render(); }));

        var filtered = all.Where(a => medalFilter switch {
            "Desbloqueadas" => a.Unlocked,
            "En progreso" => !a.Unlocked,
            "Diamante" => a.Tier == "Diamante",
            "Platino" => a.Tier == "Platino",
            "Oro" => a.Tier == "Oro",
            "Plata" => a.Tier == "Plata",
            "Bronce" => a.Tier == "Bronce",
            _ => true
        }).ToArray();

        for (var i = 0; i < filtered.Length; i += 4) {
            var cards = filtered.Skip(i).Take(4).Select(a => RenderMedalInsigniaCard(a)).ToArray();
            Page.Children.Add(Columns(cards));
        }

        if (filtered.Length == 0) {
            Page.Children.Add(Card(V(10, Txt("No hay medallas en este filtro.", 14, "#9DA7AB")), 16));
        }

        Page.Children.Add(Txt("Modelos 3D generados procedimentalmente con profundidad, rotación y reflejo dinámico de Atmósfera.", 11, "#85959C"));
    }

    private UIElement RenderMedalInsigniaCard(Achievement a)
    {
        var badgeColor = a.Color;
        var isUnlocked = a.Unlocked;

        var atmosColor = dashboardAtmosphere?.Accent?.Color ?? ParseHexColor(a.Color);
        var medal3D = new Medal3DView(54, autoRotate: true, enableDrag: false)
        {
            Tier = a.Tier,
            Symbol = a.Symbol,
            MetalHex = a.Color,
            AtmosphereColor = atmosColor,
            IsUnlocked = isUnlocked
        };

        var medalContainer = new Border
        {
            Width = 56,
            Height = 56,
            CornerRadius = new CornerRadius(8),
            Background = Brush("#0D1417"),
            BorderBrush = Brush(isUnlocked ? badgeColor : "#1D282D"),
            BorderThickness = new Thickness(1),
            Child = medal3D
        };

        var tierPill = new Border {
            Background = Brush(isUnlocked ? "#1A2429" : "#131A1D"),
            BorderBrush = Brush(isUnlocked ? badgeColor : "#28343B"),
            BorderThickness = new Thickness(1),
            CornerRadius = new CornerRadius(8),
            Padding = new Thickness(6, 2, 6, 2),
            Child = Txt(a.Tier.ToUpperInvariant(), 9, isUnlocked ? badgeColor : "#7D8E96")
        };

        var catPill = new Border {
            Background = Brush("#101618"),
            CornerRadius = new CornerRadius(6),
            Padding = new Thickness(6, 2, 6, 2),
            Child = Txt(a.Category, 9, "#7A8C94")
        };

        var titleBlock = Txt(a.Name, 14, isUnlocked ? "#F2F2EF" : "#8E9DA4", serif: true);
        var subBlock = Txt(a.Subtitle, 11, "#9DA7AB");
        var descBlock = Txt(a.Description, 10, "#73848D");
        descBlock.MaxLines = 2; descBlock.TextTrimming = TextTrimming.CharacterEllipsis;

        var progress = new ProgressBar {
            Minimum = 0,
            Maximum = a.Target,
            Value = Math.Min(a.Progress, a.Target),
            Foreground = Brush(isUnlocked ? badgeColor : "#4B5B63"),
            CornerRadius = new CornerRadius(3),
            Height = 4
        };

        UIElement bottomRow = isUnlocked
            ? H(6, Txt("Desbloqueada", 10, "#9FCBB0"), Link("Inspeccionar 3D →", () => _ = Showcase3DMedalDialog(a)))
            : Txt($"{Math.Floor(a.Progress):0} / {a.Target:0} ({Math.Min(100, Math.Floor(a.Progress / a.Target * 100)):0}%)", 10, "#71838B");

        var cardContent = V(7,
            Split(medalContainer, V(3, tierPill, catPill)),
            titleBlock,
            subBlock,
            descBlock,
            progress,
            bottomRow
        );

        var card = Card(cardContent, 14);
        if (isUnlocked) card.BorderBrush = Brush(badgeColor);
        card.Tapped += (_, _) => _ = Showcase3DMedalDialog(a);
        return card;
    }

    private async Task Showcase3DMedalDialog(Achievement a)
    {
        var atmosColor = dashboardAtmosphere?.Accent?.Color ?? ParseHexColor(a.Color);
        var medal3D = new Medal3DView(200, autoRotate: true, enableDrag: true)
        {
            Tier = a.Tier,
            Symbol = a.Symbol,
            MetalHex = a.Color,
            AtmosphereColor = atmosColor,
            IsUnlocked = a.Unlocked,
            HorizontalAlignment = HorizontalAlignment.Center
        };

        var container = new Border
        {
            Width = 220,
            Height = 220,
            Background = Brush("#070B0D"),
            BorderBrush = Brush(a.Unlocked ? a.Color : "#1D272B"),
            BorderThickness = new Thickness(1),
            CornerRadius = new CornerRadius(12),
            HorizontalAlignment = HorizontalAlignment.Center,
            Child = medal3D
        };

        var content = V(12,
            container,
            Txt("Arrastra con el ratón para rotar el modelo 3D en cualquier ángulo.", 11, "#7D8F98"),
            Split(
                Txt(a.Name, 22, serif: true),
                new Border
                {
                    Background = Brush("#141D20"),
                    BorderBrush = Brush(a.Unlocked ? a.Color : "#2B383F"),
                    BorderThickness = new Thickness(1),
                    CornerRadius = new CornerRadius(8),
                    Padding = new Thickness(8, 3, 8, 3),
                    Child = Txt(a.Tier.ToUpperInvariant() + " · " + a.Category, 10, a.Unlocked ? a.Color : "#7B8B92")
                }
            ),
            Txt(a.Description, 13, "#A4B1B7"),
            Txt(a.Unlocked ? "Estado: Medalla desbloqueada y acuñada en tu archivo personal." : $"Progreso: {Math.Floor(a.Progress):0} / {a.Target:0} ({Math.Min(100, Math.Floor(a.Progress / a.Target * 100)):0}%)", 12, a.Unlocked ? "#8ACEA3" : "#D7B779"),
            Txt("Reflejo acústico de Atmósfera activo sobre el acabado metálico.", 10, "#5E6F78")
        );

        var dialog = new ContentDialog
        {
            XamlRoot = Root.XamlRoot,
            Title = "Modelo 3D de Medalla",
            Content = content,
            CloseButtonText = "Cerrar",
            PrimaryButtonText = a.Unlocked ? "Compartir" : null,
            RequestedTheme = LightTheme ? ElementTheme.Light : ElementTheme.Dark
        };

        if (await dialog.ShowAsync() == ContentDialogResult.Primary && a.Unlocked)
        {
            _ = ShareAchievement(a);
        }
    }

    private async Task ShareAchievement(Achievement achievement)
    {
        if (!account.SignedIn) { ShowNotice("Inicia sesión antes de compartir una medalla."); return; }
        if (socialPrivacy.Visibility == "Privado") { ShowNotice("Elige quién puede ver tu perfil en Configuración → Social."); return; }
        var confirmation = new ContentDialog { XamlRoot = Root.XamlRoot, Title = "Compartir medalla",
            Content = $"Publicar «{achievement.Name}» en el feed para quienes pueden ver tu perfil. No se compartirá tu historial de escuchas.",
            PrimaryButtonText = "Compartir", CloseButtonText = "Cancelar", RequestedTheme = LightTheme ? ElementTheme.Light : ElementTheme.Dark };
        if (await confirmation.ShowAsync() != ContentDialogResult.Primary) return;
        try {
            await new SocialClient(account).Request("social/events", HttpMethod.Post, new { type = "achievement", payload = new { title = "Desbloqueó «" + achievement.Name + "»", detail = achievement.Subtitle } });
            ShowNotice("Medalla compartida.");
        } catch (Exception ex) { ShowNotice(ex.Message); }
    }

    private void ShowPublicPreview()
    {
        Navigate("VistaPublica");
    }

    private void PublicPreviewView()
    {
        var rows = AllRows.Where(s => s.EndedAt.HasValue).ToArray();
        var tracks = LibraryAnalytics.Group(rows, "Canciones");
        var artists = LibraryAnalytics.Group(rows, "Artistas");
        var albums = LibraryAnalytics.Group(rows, "Álbumes");
        var genreReport = GenreAnalytics.Compute(rows);
        var name = string.IsNullOrWhiteSpace(localName) ? "Tu perfil" : localName;
        var handle = string.IsNullOrWhiteSpace(identity.Username) ? "@sin_nombre" : "@" + identity.Username;
        var accent = string.IsNullOrWhiteSpace(identity.AccentColor) ? "#8ACEA3" : identity.AccentColor;
        var bannerFile = !string.IsNullOrWhiteSpace(bannerImagePath) && File.Exists(bannerImagePath)
            ? bannerImagePath
            : (!string.IsNullOrWhiteSpace(identity.BannerPath) && File.Exists(identity.BannerPath) ? identity.BannerPath : null);

        var noticeBar = Card(Split(
            H(12,
                new FontIcon { Glyph = "\uE7B3", FontSize = 18, Foreground = Brush("#38BDF8") },
                V(2,
                    Txt("Modo Vista Pública · Simulación exacta de cómo otros ven tu perfil", 13, "#F2F2EF"),
                    Txt(socialPrivacy.Visibility == "Privado"
                        ? "Estado: Perfil Privado · La mayoría de tus estadísticas están ocultas a visitantes."
                        : $"Estado: {socialPrivacy.Visibility} · Mostrando los módulos permitidos por tu privacidad.", 11, "#9DA7AB")
                )
            ),
            H(10,
                Btn("← Volver a mi perfil", () => Navigate("Perfil")),
                Btn("Ajustar privacidad", () => { settingsTab = "Social"; Navigate("Configuración"); })
            )
        ), 12);
        Page.Children.Add(noticeBar);

        if (socialPrivacy.Visibility == "Privado") {
            var privateHero = Card(V(16,
                new FontIcon { Glyph = "\uE72E", FontSize = 36, Foreground = Brush("#D7B779") },
                Txt("Este perfil es privado", 24, serif: true),
                Txt("Has configurado tu perfil como privado. Otros usuarios y visitantes solo podrán ver tu foto, nombre y bio, pero tus canciones, artistas, tiempo escuchado y medallas permanecen protegidos.", 13, "#9DA7AB"),
                H(10,
                    Btn("Cambiar a perfil público", () => { socialPrivacy = socialPrivacy with { Visibility = "Público" }; SaveSocialPreferences(); }),
                    Btn("Volver a mi perfil", () => Navigate("Perfil"))
                )
            ), 26);
            Page.Children.Add(privateHero);
            return;
        }

        // Render full public profile
        var bannerBox = new Grid { Height = 148, CornerRadius = new CornerRadius(10, 10, 0, 0) };
        if (bannerFile is not null) {
            bannerBox.Children.Add(new Image { Source = new BitmapImage(new Uri(bannerFile)), Stretch = Stretch.UniformToFill });
        } else {
            bannerBox.Background = new LinearGradientBrush {
                StartPoint = new Windows.Foundation.Point(0, 0),
                EndPoint = new Windows.Foundation.Point(1, 1),
                GradientStops = {
                    new GradientStop { Color = ColorOf("#0B1820"), Offset = 0 },
                    new GradientStop { Color = ColorOf(accent), Offset = 0.5 },
                    new GradientStop { Color = ColorOf("#141A1C"), Offset = 1 }
                }
            };
        }
        bannerBox.Children.Add(new Border {
            Background = new LinearGradientBrush {
                StartPoint = new Windows.Foundation.Point(0, 0),
                EndPoint = new Windows.Foundation.Point(0, 1),
                GradientStops = {
                    new GradientStop { Color = Color.FromArgb(30, 0, 0, 0), Offset = 0 },
                    new GradientStop { Color = Color.FromArgb(210, 10, 14, 16), Offset = 1 }
                }
            }
        });

        var avatarBorder = new Border {
            Width = 96, Height = 96, CornerRadius = new CornerRadius(48),
            BorderThickness = new Thickness(3), BorderBrush = Brush(accent),
            Margin = new Thickness(0, -48, 0, 0),
            Child = Artwork(profileImagePath, "Foto de perfil", 90, true)
        };

        var titleBadgeText = string.IsNullOrWhiteSpace(identity.TitleBadge) ? genreReport.Archetype : identity.TitleBadge;
        var titlePill = new Border {
            Background = Brush("#1C282C"),
            BorderBrush = Brush(accent),
            BorderThickness = new Thickness(1),
            CornerRadius = new CornerRadius(12),
            Padding = new Thickness(9, 2, 9, 2),
            Child = Txt(titleBadgeText, 11, accent)
        };

        var publicCard = new Border {
            CornerRadius = new CornerRadius(10),
            BorderThickness = new Thickness(1),
            BorderBrush = Brush("#233136"),
            Background = Brush("#101719"),
            Child = V(0,
                bannerBox,
                new Grid {
                    Padding = new Thickness(20, 0, 20, 20),
                    Children = {
                        V(12,
                            avatarBorder,
                            V(5,
                                H(10, Txt(name, 28, serif: true), titlePill),
                                H(12,
                                    Txt(handle, 13, "#9FBAC7"),
                                    Txt(string.IsNullOrWhiteSpace(identity.Country) ? "Local (este PC)" : identity.Country, 12, "#8799A1"),
                                    Txt(genreReport.DominantGenre, 12, "#A4C7D5")
                                ),
                                Txt(string.IsNullOrWhiteSpace(identity.Bio) ? "Sin biografía declarada." : identity.Bio, 13, "#BBC7CD")
                            )
                        )
                    }
                }
            )
        };
        Page.Children.Add(publicCard);

        if (socialPrivacy.ShowStats) {
            var metrics = Columns(
                Metric("Tiempo escuchado", socialPrivacy.ShowListeningTime ? Duration(rows.Sum(s => s.ListenedMs)) : "Oculto"),
                Metric("Canciones", socialPrivacy.ShowTracks ? tracks.Count.ToString() : "Oculto"),
                Metric("Artistas", socialPrivacy.ShowArtists ? artists.Count.ToString() : "Oculto"),
                Metric("Álbumes", socialPrivacy.ShowAlbums ? albums.Count.ToString() : "Oculto")
            );
            metrics.ColumnSpacing = 9;
            Page.Children.Add(metrics);
        }

        if (socialPrivacy.ShowArtists || socialPrivacy.ShowTracks) {
            UIElement artistsSection = socialPrivacy.ShowArtists
                ? Card(V(12, Txt("Artistas principales", 20, serif: true), MusicList(artists.Take(5), "Artistas")))
                : Card(V(10, Txt("Artistas principales", 20, serif: true), Txt("El usuario ha configurado los artistas como privados.", 12, "#9DA7AB")));
            UIElement tracksSection = socialPrivacy.ShowTracks
                ? Card(V(12, Txt("Canciones principales", 20, serif: true), MusicList(tracks.Take(5), "Canciones")))
                : Card(V(10, Txt("Canciones principales", 20, serif: true), Txt("El usuario ha configurado las canciones como privadas.", 12, "#9DA7AB")));
            Page.Children.Add(Columns(artistsSection, tracksSection));
        }

        if (socialPrivacy.ShowGenres) {
            var genreCard = Card(V(12,
                Split(Txt("Géneros musicales", 20, serif: true), Txt(genreReport.Archetype, 11, "#8ACEA3")),
                Txt(genreReport.ArchetypeDescription, 12, "#9DA7AB"),
                Rankings(genreReport.TopGenres.Select(g => (g.Name, g.ListenedMs)))
            ));
            Page.Children.Add(genreCard);
        }

        if (socialPrivacy.ShowAchievements) {
            var unlockedBadges = Achievements.Evaluate(rows).Where(a => a.Unlocked).ToArray();
            var badgeList = V(12, Txt("Insignias y Medallas desbloqueadas", 20, serif: true), Txt($"{unlockedBadges.Length} medallas públicas.", 12, "#9DA7AB"));
            for (var i = 0; i < unlockedBadges.Length; i += 4) {
                var chunk = unlockedBadges.Skip(i).Take(4).Select(a => RenderMedalInsigniaCard(a)).ToArray();
                badgeList.Children.Add(Columns(chunk));
            }
            if (unlockedBadges.Length == 0) badgeList.Children.Add(Txt("Aún no hay medallas desbloqueadas visibles.", 12, "#9DA7AB"));
            Page.Children.Add(Card(badgeList));
        }
    }

    private void SocialView()
    {
        Heading("Social", "Comparte tu historia musical cuando tú lo decidas.");
        Page.Children.Add(Card(V(14, Txt("Tú decides qué compartir", 23, serif: true), Txt("Tu historial completo sigue en este PC. Publicar un perfil requiere pulsar el botón en Configuración; ninguna escucha genera una publicación automática.", 13, "#9DA7AB"), H(10, Btn("Privacidad social", () => { settingsTab = "Social"; Navigate("Configuración"); }), Btn("Mi perfil", () => Navigate("Perfil"))))));
        if (!account.SignedIn) { Page.Children.Add(Empty("Inicia sesión para conectar con personas.", "Puedes seguir usando toda tu biblioteca y estadísticas sin cuenta.")); Page.Children.Add(Btn("Iniciar sesión", () => ShowAuth("login"))); return; }
        var search = new TextBox { PlaceholderText = "Buscar personas por nombre o @usuario", MaxLength = 40 };
        var results = V(10);
        Page.Children.Add(Card(V(12, Txt("Personas", 19, serif: true), H(8, search, Btn("Buscar", async () => await SearchPeople(search.Text, results))), results)));
        var feed = V(12, Txt("Cargando actividad…", 12, "#9DA7AB"));
        Page.Children.Add(Card(V(13, Split(Txt("De personas que sigues", 19, serif: true), Btn("Actualizar", async () => await LoadSocialFeed(feed))), feed)));
        _ = LoadSocialFeed(feed);
    }

    private async Task SearchPeople(string query, StackPanel results)
    {
        results.Children.Clear();
        if (query.Trim().Length < 2) { results.Children.Add(Txt("Escribe al menos dos caracteres.", 12, "#9DA7AB")); return; }
        try {
            var people = await new SocialClient(account).Request("social/people?q=" + Uri.EscapeDataString(query.Trim()));
            if (route != "Social") return;
            foreach (var person in people.EnumerateArray()) {
                var username = person.GetProperty("username").GetString() ?? "";
                results.Children.Add(Split(V(3, Txt(person.GetProperty("displayName").GetString() ?? username, 14), Txt("@" + username, 11, "#9DA7AB")), Btn("Ver perfil completo →", async () => await OpenExternalProfile(username))));
            }
            if (people.GetArrayLength() == 0) results.Children.Add(Txt("No hay perfiles públicos con ese nombre.", 12, "#9DA7AB"));
        } catch (Exception ex) { results.Children.Add(Txt(ex.Message, 12, "#D8AE92")); }
    }

    private string externalUsername = "";
    private JsonElement? externalProfileJson = null;
    private string externalProfileTab = "Resumen";
    private bool externalProfileLoading = false;
    private string externalProfileError = "";

    private async Task OpenExternalProfile(string username)
    {
        externalUsername = username;
        externalProfileTab = "Resumen";
        externalProfileLoading = true;
        externalProfileError = "";
        externalProfileJson = null;
        Navigate("PerfilExterno");
        try {
            externalProfileJson = await new SocialClient(account).Request("social/users/" + Uri.EscapeDataString(username));
            externalProfileLoading = false;
            if (route == "PerfilExterno") Render();
        } catch (Exception ex) {
            externalProfileLoading = false;
            externalProfileError = ex.Message;
            if (route == "PerfilExterno") Render();
        }
    }

    private async Task ToggleFollowExternal()
    {
        if (externalProfileJson is null) return;
        var p = externalProfileJson.Value;
        var following = p.TryGetProperty("isFollowing", out var f) && f.GetBoolean();
        try {
            await new SocialClient(account).Request("social/users/" + Uri.EscapeDataString(externalUsername) + "/follow", following ? HttpMethod.Delete : HttpMethod.Post);
            ShowNotice(following ? "Dejaste de seguir a @" + externalUsername : "Ahora sigues a @" + externalUsername);
            externalProfileJson = await new SocialClient(account).Request("social/users/" + Uri.EscapeDataString(externalUsername));
            if (route == "PerfilExterno") Render();
        } catch (Exception ex) { ShowNotice(ex.Message); }
    }

    private void ExternalProfileView()
    {
        var topBar = Split(Link("← Volver a Social", () => Navigate("Social")), H(10, Btn("Actualizar", async () => await OpenExternalProfile(externalUsername))));
        Page.Children.Add(topBar);

        if (externalProfileLoading) {
            Page.Children.Add(Card(V(16, Txt("Cargando perfil musical...", 20, serif: true), Txt("Consultando información pública de @" + externalUsername + "...", 13, "#9DA7AB")), 28));
            return;
        }

        if (!string.IsNullOrEmpty(externalProfileError) || externalProfileJson is null) {
            Page.Children.Add(Card(V(16, Txt("No se pudo cargar el perfil", 20, serif: true), Txt(string.IsNullOrEmpty(externalProfileError) ? "Perfil no disponible." : externalProfileError, 13, "#D8AE92"), Btn("Volver a Social", () => Navigate("Social"))), 28));
            return;
        }

        var p = externalProfileJson.Value;
        var name = p.TryGetProperty("displayName", out var dn) ? dn.GetString() ?? externalUsername : externalUsername;
        var bio = p.TryGetProperty("bio", out var b) ? b.GetString() ?? "" : "";
        var country = p.TryGetProperty("country", out var c) ? c.GetString() ?? "" : "";
        var visibility = p.TryGetProperty("visibility", out var v) ? v.GetString() ?? "public" : "public";
        var followers = p.TryGetProperty("followers", out var fo) ? fo.GetInt32() : 0;
        var followingCount = p.TryGetProperty("following", out var fw) ? fw.GetInt32() : 0;
        var isFollowing = p.TryGetProperty("isFollowing", out var isF) && isF.GetBoolean();
        var own = p.TryGetProperty("own", out var o) && o.GetBoolean();
        var snapshot = p.TryGetProperty("snapshot", out var s) ? s : default;

        var isOfficial = externalUsername.Equals("moodm", StringComparison.OrdinalIgnoreCase) || (snapshot.ValueKind == JsonValueKind.Object && snapshot.TryGetProperty("isOfficial", out var off) && off.GetBoolean());

        if (visibility == "private" && !own) {
            var privateHero = Card(V(14,
                new FontIcon { Glyph = "\uE72E", FontSize = 36, Foreground = Brush("#D7B779") },
                Txt("Este perfil es privado", 24, serif: true),
                Txt("Solo los seguidores confirmados por @" + externalUsername + " pueden ver su actividad y música.", 13, "#9DA7AB"),
                H(10, Btn(isFollowing ? "Dejar de seguir" : "Seguir a @" + externalUsername, async () => await ToggleFollowExternal()), Btn("Volver a Social", () => Navigate("Social")))), 26);
            Page.Children.Add(privateHero);
            return;
        }

        // Hero Card
        var initial = string.IsNullOrWhiteSpace(name) ? "?" : name.Substring(0, 1).ToUpperInvariant();
        var avatarBorder = new Border {
            Width = 84, Height = 84, CornerRadius = new CornerRadius(42),
            Background = Brush(isOfficial ? "#1B3B2B" : "#1A252C"),
            Child = new TextBlock { Text = isOfficial ? "O" : initial, FontSize = 32, HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center, Foreground = Brush(isOfficial ? "#8ACEA3" : "#F2F2EF") }
        };

        var nameRow = H(8, Txt(name, 28, serif: true));
        if (isOfficial) nameRow.Children.Add(new Border { Background = Brush("#1B3B2B"), CornerRadius = new CornerRadius(4), Padding = new Thickness(6, 2, 6, 2), Child = Txt("OFICIAL", 11, "#8ACEA3") });

        var handleRow = Txt("@" + externalUsername + (string.IsNullOrWhiteSpace(country) ? "" : " · " + country), 13, "#9FBAC7");
        var bioTxt = Txt(string.IsNullOrWhiteSpace(bio) ? "Sin biografía disponible." : bio, 13, "#BBC7CD");
        var countsRow = Txt($"{followers} seguidores · {followingCount} siguiendo", 12, "#8799A1");

        var actionRow = H(10);
        if (!own) {
            actionRow.Children.Add(Btn(isFollowing ? "Siguiendo" : "+ Seguir", async () => await ToggleFollowExternal()));
            actionRow.Children.Add(Btn("Afinidad musical", () => { externalProfileTab = "Afinidad"; Render(); }));
            actionRow.Children.Add(Btn("··· Opciones", async () => await OtherProfileActions(externalUsername)));
        } else {
            actionRow.Children.Add(Btn("Editar mi perfil", () => Navigate("Perfil")));
        }

        var hero = Card(V(16, H(20, avatarBorder, V(4, nameRow, handleRow, bioTxt, countsRow)), actionRow), 26);
        Page.Children.Add(hero);

        // Snapshot parsing
        int? listeningMinutes = null;
        int? tracksCount = null;
        int? artistsCount = null;
        int? albumsCount = null;
        List<string> topArtists = new();
        List<string> topAlbums = new();
        List<string> topTracks = new();
        List<string> topGenres = new();
        List<string> favorites = new();
        List<string> achievements = new();

        if (snapshot.ValueKind == JsonValueKind.Object) {
            if (snapshot.TryGetProperty("listeningMinutes", out var lm) && lm.TryGetInt32(out var lmi)) listeningMinutes = lmi;
            if (snapshot.TryGetProperty("tracks", out var tc) && tc.TryGetInt32(out var tci)) tracksCount = tci;
            if (snapshot.TryGetProperty("artists", out var ac) && ac.TryGetInt32(out var aci)) artistsCount = aci;
            if (snapshot.TryGetProperty("albums", out var alc) && alc.TryGetInt32(out var alci)) albumsCount = alci;

            if (snapshot.TryGetProperty("topArtists", out var ta) && ta.ValueKind == JsonValueKind.Array) foreach (var item in ta.EnumerateArray()) if (item.GetString() is { } sItem) topArtists.Add(sItem);
            if (snapshot.TryGetProperty("topAlbums", out var talb) && talb.ValueKind == JsonValueKind.Array) foreach (var item in talb.EnumerateArray()) if (item.GetString() is { } sItem) topAlbums.Add(sItem);
            if (snapshot.TryGetProperty("topTracks", out var tt) && tt.ValueKind == JsonValueKind.Array) foreach (var item in tt.EnumerateArray()) if (item.GetString() is { } sItem) topTracks.Add(sItem);
            if (snapshot.TryGetProperty("topGenres", out var tg) && tg.ValueKind == JsonValueKind.Array) foreach (var item in tg.EnumerateArray()) if (item.GetString() is { } sItem) topGenres.Add(sItem);
            if (snapshot.TryGetProperty("favorites", out var fav) && fav.ValueKind == JsonValueKind.Array) foreach (var item in fav.EnumerateArray()) if (item.GetString() is { } sItem) favorites.Add(sItem);
            if (snapshot.TryGetProperty("achievements", out var ach) && ach.ValueKind == JsonValueKind.Array) foreach (var item in ach.EnumerateArray()) if (item.GetString() is { } sItem) achievements.Add(sItem);
        }

        // Metrics strip
        var metrics = Columns(
            Metric("Tiempo escuchado", listeningMinutes.HasValue ? Duration((long)listeningMinutes.Value * 60000) : "Público"),
            Metric("Canciones", tracksCount.HasValue ? tracksCount.Value.ToString() : (topTracks.Count > 0 ? topTracks.Count.ToString() : "—")),
            Metric("Artistas", artistsCount.HasValue ? artistsCount.Value.ToString() : (topArtists.Count > 0 ? topArtists.Count.ToString() : "—")),
            Metric("Álbumes", albumsCount.HasValue ? albumsCount.Value.ToString() : (topAlbums.Count > 0 ? topAlbums.Count.ToString() : "—"))
        );
        metrics.ColumnSpacing = 9;
        Page.Children.Add(metrics);

        // Tabs
        Page.Children.Add(Tabs(new[] { "Resumen", "Música & Top", "Medallas", "Afinidad" }, externalProfileTab, t => { externalProfileTab = t; Render(); }));

        if (externalProfileTab == "Resumen") {
            var artistsList = V(8);
            if (topArtists.Count > 0) {
                int rank = 1;
                foreach (var artist in topArtists.Take(6)) {
                    artistsList.Children.Add(Split(Txt($"{rank++}. {artist}", 13), Txt("Top Artista", 11, "#9FBAC7")));
                }
            } else artistsList.Children.Add(Txt("No hay artistas compartidos en este perfil.", 12, "#9DA7AB"));

            var tracksList = V(8);
            if (topTracks.Count > 0) {
                int rank = 1;
                foreach (var track in topTracks.Take(6)) {
                    tracksList.Children.Add(Split(Txt($"{rank++}. {track}", 13), Txt("Canción", 11, "#9FBAC7")));
                }
            } else tracksList.Children.Add(Txt("No hay canciones compartidas en este perfil.", 12, "#9DA7AB"));

            Page.Children.Add(Columns(Card(V(12, Txt("Artistas principales", 19, serif: true), artistsList)), Card(V(12, Txt("Canciones principales", 19, serif: true), tracksList))));

            var genresList = V(8);
            if (topGenres.Count > 0) {
                foreach (var g in topGenres) genresList.Children.Add(Txt(g, 13));
            } else genresList.Children.Add(Txt("Sin géneros declarados.", 12, "#9DA7AB"));

            var albumsList = V(8);
            if (topAlbums.Count > 0) {
                int rank = 1;
                foreach (var album in topAlbums.Take(6)) albumsList.Children.Add(Txt($"{rank++}. {album}", 13));
            } else albumsList.Children.Add(Txt("Sin álbumes compartidos.", 12, "#9DA7AB"));

            Page.Children.Add(Columns(Card(V(12, Txt("Álbumes favoritos", 19, serif: true), albumsList)), Card(V(12, Txt("Géneros musicales", 19, serif: true), genresList))));
            return;
        }

        if (externalProfileTab == "Música & Top") {
            var fullArtists = V(8);
            if (topArtists.Count > 0) {
                int rank = 1;
                foreach (var a in topArtists) fullArtists.Children.Add(Split(Txt($"{rank++}. {a}", 14), Txt("Artista destacado", 11, "#8799A1")));
            } else fullArtists.Children.Add(Txt("Sin lista de artistas.", 12, "#9DA7AB"));

            var fullFavs = V(8);
            if (favorites.Count > 0) {
                foreach (var f in favorites) fullFavs.Children.Add(Txt(f, 13));
            } else if (topTracks.Count > 0) {
                int rank = 1;
                foreach (var t in topTracks) fullFavs.Children.Add(Txt($"{rank++}. {t}", 13));
            } else fullFavs.Children.Add(Txt("Sin canciones destacadas.", 12, "#9DA7AB"));

            Page.Children.Add(Columns(Card(V(12, Txt("Colección de artistas", 19, serif: true), fullArtists)), Card(V(12, Txt("Canciones y favoritos", 19, serif: true), fullFavs))));
            return;
        }

        if (externalProfileTab == "Medallas") {
            var all16 = new Achievement[] {
                new("Primer ritmo", "2 horas", "I", (listeningMinutes ?? 0) >= 120 ? 2 : 1, 2, "Bronce", "Escucha", "#9E6038", "\uE768", "Primeras 2 horas de música registradas."),
                new("Sesión amplia", "8 horas", "II", (listeningMinutes ?? 0) >= 480 ? 8 : 4, 8, "Bronce", "Escucha", "#9E6038", "\uE8D6", "Ocho horas de música acompañando tu día a día."),
                new("En sintonía", "20 horas", "III", (listeningMinutes ?? 0) >= 1200 ? 20 : 10, 20, "Plata", "Escucha", "#8E9CA6", "\uE93C", "La música ya forma parte esencial de tu rutina diaria."),
                new("Ritmo constante", "40 horas", "IV", (listeningMinutes ?? 0) >= 2400 ? 40 : 20, 40, "Plata", "Escucha", "#8E9CA6", "\uE8D4", "Cuarenta horas de escucha registradas localmente."),
                new("Oyente firme", "75 horas", "V", (listeningMinutes ?? 0) >= 4500 ? 75 : 30, 75, "Oro", "Escucha", "#C5A046", "\uE776", "Dedicación y constancia musical ejemplares."),
                new("Huella sonora", "150 horas", "VI", (listeningMinutes ?? 0) >= 9000 ? 150 : 50, 150, "Oro", "Escucha", "#C5A046", "\uE735", "Una biblioteca vibrante de memorias y melodías."),
                new("Memoria musical", "300 horas", "VII", (listeningMinutes ?? 0) >= 18000 ? 300 : 100, 300, "Platino", "Escucha", "#728994", "\uEC15", "Trescientos episodios sonoros marcando tu historia."),
                new("Archivo vivo", "750 horas", "VIII", (listeningMinutes ?? 0) >= 45000 ? 750 : 250, 750, "Diamante", "Escucha", "#8A78A5", "\uE7BE", "Maestría y leyenda auditiva: un archivo personal."),
                new("Descubrimiento inicial", "25 canciones", "IX", (tracksCount ?? topTracks.Count), 25, "Bronce", "Exploración", "#9E6038", "\uE721", "Comenzando a catalogar diferentes piezas sonoras."),
                new("Explorador", "50 canciones distintas", "X", (tracksCount ?? topTracks.Count), 50, "Plata", "Exploración", "#8E9CA6", "\uE721", "Curiosidad activa y oído abierto a nuevas melodías."),
                new("Voces nuevas", "50 artistas", "XI", (artistsCount ?? topArtists.Count), 50, "Oro", "Exploración", "#C5A046", "\uE77B", "Medio centenar de talentos e intérpretes."),
                new("Colección creciente", "25 álbumes", "XII", (albumsCount ?? topAlbums.Count), 25, "Plata", "Colección", "#8E9CA6", "\uE8F1", "Apreciación de obras completas y conceptos de disco."),
                new("Mapa sonoro", "8 géneros", "XIII", topGenres.Count, 8, "Platino", "Exploración", "#728994", "\uE9D9", "Diversidad y apertura a múltiples paisajes sonoros."),
                new("Constancia", "14 días", "XIV", achievements.Contains("Constancia") ? 14 : 0, 14, "Oro", "Constancia", "#C5A046", "\uE787", "Dos semanas de ritmo ininterrumpido en Moodm."),
                new("En rotación", "25 repeticiones", "XV", achievements.Contains("En rotación") ? 25 : 0, 25, "Bronce", "Fidelidad", "#9E6038", "\uE72C", "Canciones magnéticas en rotación constante."),
                new("Nocturno", "20 horas nocturnas", "XVI", achievements.Contains("Nocturno") ? 20 : 0, 20, "Diamante", "Nocturno", "#8A78A5", "\uE708", "Música en la quietud de la noche y madrugadas.")
            };

            var unlockedCount = all16.Count(m => m.Unlocked);
            Page.Children.Add(Txt($"{unlockedCount} de 16 medallas públicas · calculadas desde las sesiones compartidas", 13, "#9DA7AB"));

            for (var i = 0; i < all16.Length; i += 4) {
                var chunk = all16.Skip(i).Take(4).Select(m => RenderMedalInsigniaCard(m)).ToArray();
                Page.Children.Add(Columns(chunk));
            }
            return;
        }

        if (externalProfileTab == "Afinidad") {
            var localArtists = AllRows.Select(r => r.Artist).Where(a => !string.IsNullOrWhiteSpace(a)).Distinct(StringComparer.OrdinalIgnoreCase).ToHashSet();
            var sharedArtists = topArtists.Where(a => localArtists.Contains(a)).ToArray();

            int affinityScore;
            if (isOfficial) affinityScore = 100;
            else if (topArtists.Count == 0) affinityScore = 20;
            else {
                var ratio = (double)sharedArtists.Length / Math.Min(topArtists.Count, 10);
                affinityScore = Math.Min(100, (int)Math.Round(ratio * 100));
                if (affinityScore < 15 && topGenres.Count > 0) affinityScore = 35; // base musical
            }

            var affinityCard = Card(V(14,
                Txt("Compatibilidad musical con @" + externalUsername, 20, serif: true),
                H(12,
                    Txt(affinityScore + "%", 38, serif: true, color: affinityScore >= 60 ? "#8ACEA3" : "#DAC9AB"),
                    V(2,
                        Txt(affinityScore >= 70 ? "¡Compatibilidad muy alta!" : affinityScore >= 40 ? "Compatibilidad moderada" : "Descubrimiento y variedad", 15, "#F2F2EF"),
                        Txt(affinityScore >= 70 ? "Comparten una base sólida de artistas y estilos." : affinityScore >= 40 ? "Tienen varios artistas en común y géneros similares." : "Tienen gustos diferentes pero complementarios para descubrir música.", 12, "#9DA7AB")
                    )
                ),
                new ProgressBar { Minimum = 0, Maximum = 100, Value = affinityScore, Foreground = Brush(affinityScore >= 60 ? "#8ACEA3" : "#DAC9AB"), Height = 6 }
            ), 24);
            Page.Children.Add(affinityCard);

            var sharedList = V(8);
            if (sharedArtists.Length > 0) {
                foreach (var a in sharedArtists) sharedList.Children.Add(Txt(a, 13, "#8ACEA3"));
            } else {
                sharedList.Children.Add(Txt("Aún no tienes artistas de su top registrados en tus escuchas locales.", 12, "#9DA7AB"));
                sharedList.Children.Add(Txt("Escucha canciones de " + (topArtists.FirstOrDefault() ?? "sus recomendaciones") + " para conectar gustos.", 11, "#8799A1"));
            }

            Page.Children.Add(Card(V(12, Txt("Artistas en común que ambos escuchan (" + sharedArtists.Length + ")", 18, serif: true), sharedList), 20));
        }
    }

    private async Task OtherProfileActions(string username)
    {
        var choice = new ContentDialog { XamlRoot = Root.XamlRoot, Title = "@" + username,
            Content = "Bloquear elimina la relación mutua y oculta el perfil. Reportar envía una denuncia al servicio social.",
            PrimaryButtonText = "Bloquear", SecondaryButtonText = "Reportar", CloseButtonText = "Cancelar", RequestedTheme = LightTheme ? ElementTheme.Light : ElementTheme.Dark };
        var selected = await choice.ShowAsync();
        try {
            if (selected == ContentDialogResult.Primary) {
                await new SocialClient(account).Request("social/users/" + Uri.EscapeDataString(username) + "/block", HttpMethod.Post);
                ShowNotice("Bloqueaste a @" + username);
            } else if (selected == ContentDialogResult.Secondary) {
                var reason = new ComboBox { ItemsSource = new[] { "Suplantación", "Contenido ofensivo", "Spam", "Otro" }, SelectedIndex = 0 };
                var report = new ContentDialog { XamlRoot = Root.XamlRoot, Title = "Reportar @" + username, Content = reason,
                    PrimaryButtonText = "Enviar reporte", CloseButtonText = "Cancelar", RequestedTheme = LightTheme ? ElementTheme.Light : ElementTheme.Dark };
                if (await report.ShowAsync() == ContentDialogResult.Primary) {
                    var code = new[] { "impersonation", "offensive", "spam", "other" }[Math.Max(0, reason.SelectedIndex)];
                    await new SocialClient(account).Request("social/users/" + Uri.EscapeDataString(username) + "/report", HttpMethod.Post, new { reason = code });
                    ShowNotice("Reporte enviado.");
                }
            }
        } catch (Exception ex) { ShowNotice(ex.Message); }
    }

    private async Task LoadSocialFeed(StackPanel feed)
    {
        feed.Children.Clear();
        try {
            var data = await new SocialClient(account).Request("social/feed");
            if (route != "Social") return;
            foreach (var item in data.GetProperty("people").EnumerateArray()) {
                var payload = item.GetProperty("payload");
                var eventId = item.GetProperty("id").GetString() ?? "";
                var itemUser = item.GetProperty("username").GetString() ?? "";
                var liked = item.GetProperty("liked").GetInt32() != 0;
                var likes = item.GetProperty("likes").GetInt32();
                feed.Children.Add(V(4, Link("@" + itemUser, async () => await OpenExternalProfile(itemUser)), Txt(payload.GetProperty("title").GetString() ?? "", 14), Txt(payload.GetProperty("detail").GetString() ?? "", 12, "#9DA7AB"), Link((liked ? "Favorito (" : "Favorito (") + likes + ")", async () => {
                    try { await new SocialClient(account).Request("social/events/" + eventId + "/like", liked ? HttpMethod.Delete : HttpMethod.Post); await LoadSocialFeed(feed); }
                    catch (Exception ex) { ShowNotice(ex.Message); }
                }), Divider()));
            }
            foreach (var item in data.GetProperty("official").EnumerateArray()) feed.Children.Add(V(4, Link("moodm. · OFICIAL", async () => await OpenExternalProfile("moodm")), Txt(item.GetProperty("title").GetString() ?? "", 14), Txt(item.GetProperty("body").GetString() ?? "", 12, "#9DA7AB"), Divider()));
            if (feed.Children.Count == 0) feed.Children.Add(Txt("El feed está vacío. Sigue perfiles públicos para ver los hitos que compartan.", 12, "#9DA7AB"));
        } catch (Exception ex) { feed.Children.Add(Txt(ex.Message, 12, "#D8AE92")); }
    }

    private async Task PublishProfile()
    {
        if (!account.SignedIn) { ShowNotice("Inicia sesión para publicar tu perfil."); return; }
        if (string.IsNullOrWhiteSpace(identity.Username)) { ShowNotice("Elige un nombre de usuario en Editar perfil."); return; }
        var view = SocialProfileBuilder.Build(localName, identity.Username, identity.Bio, identity.Country, AllRows, library.Favorites, socialPrivacy);
        var visibility = socialPrivacy.Visibility switch { "Público" => "public", "Seguidores" => "followers", _ => "private" };
        var summary = view is null ? new { } : (object)new {
            listeningMinutes = view.ListeningMinutes, tracks = view.Tracks, artists = view.Artists, albums = view.Albums,
            topArtists = view.TopArtists, topAlbums = view.TopAlbums, topTracks = view.TopTracks,
            topGenres = view.TopGenres, favorites = view.Favorites, achievements = view.Achievements
        };
        try {
            await new SocialClient(account).Request("social/me", HttpMethod.Put, new { username = identity.Username, displayName = localName, bio = identity.Bio, country = identity.Country, visibility, snapshot = summary });
            ShowNotice(visibility == "private" ? "Perfil privado guardado en Moodm Social." : "Publicaste únicamente los datos visibles en la vista previa.");
        } catch (Exception ex) { ShowNotice(ex.Message); }
    }

    private static Color ParseHexColor(string hex)
    {
        hex = (hex ?? "#C5A046").TrimStart('#');
        if (hex.Length == 6)
        {
            return Color.FromArgb(255,
                Convert.ToByte(hex.Substring(0, 2), 16),
                Convert.ToByte(hex.Substring(2, 2), 16),
                Convert.ToByte(hex.Substring(4, 2), 16));
        }
        return Color.FromArgb(255, 197, 160, 70);
    }

    private sealed class Medal3DView : Canvas
    {
    private double yaw = 0.25;
    private double pitch = 0.15;
    private readonly DispatcherTimer animTimer = new() { Interval = TimeSpan.FromMilliseconds(33) };
    private double animTime = 0;
    private bool isDragging = false;
    private Windows.Foundation.Point lastPointerPos;

    public string Tier { get; set; } = "Oro";
    public string Symbol { get; set; } = "V";
    public string MetalHex { get; set; } = "#C5A046";
    public Color AtmosphereColor { get; set; } = Color.FromArgb(255, 138, 206, 163);
    public bool IsUnlocked { get; set; } = true;
    public bool AutoRotate { get; set; } = true;
    public bool EnableDrag { get; set; } = false;

    public Medal3DView(double size = 56, bool autoRotate = true, bool enableDrag = false)
    {
        Width = size;
        Height = size;
        AutoRotate = autoRotate;
        EnableDrag = enableDrag;

        if (EnableDrag)
        {
            PointerPressed += OnPointerPressed;
            PointerMoved += OnPointerMoved;
            PointerReleased += OnPointerReleased;
            PointerCanceled += OnPointerReleased;
        }

        animTimer.Tick += (_, _) =>
        {
            if (AutoRotate && !isDragging)
            {
                animTime += 0.035;
                yaw = Math.Sin(animTime * 0.9) * 0.42;
                pitch = Math.Cos(animTime * 0.65) * 0.15;
                Render3D();
            }
        };

        Loaded += (_, _) => {
            Render3D();
            if (AutoRotate) animTimer.Start();
        };
        Unloaded += (_, _) => animTimer.Stop();
    }

    private void OnPointerPressed(object sender, PointerRoutedEventArgs e)
    {
        isDragging = true;
        lastPointerPos = e.GetCurrentPoint(this).Position;
        CapturePointer(e.Pointer);
    }

    private void OnPointerMoved(object sender, PointerRoutedEventArgs e)
    {
        if (!isDragging) return;
        var pos = e.GetCurrentPoint(this).Position;
        double dx = pos.X - lastPointerPos.X;
        double dy = pos.Y - lastPointerPos.Y;
        lastPointerPos = pos;

        yaw += dx * 0.025;
        pitch -= dy * 0.025;
        pitch = Math.Max(-1.1, Math.Min(1.1, pitch));
        Render3D();
    }

    private void OnPointerReleased(object sender, PointerRoutedEventArgs e)
    {
        isDragging = false;
        ReleasePointerCapture(e.Pointer);
    }

    private static Color ParseHex(string hex)
    {
        hex = (hex ?? "#C5A046").TrimStart('#');
        if (hex.Length == 6)
        {
            return Color.FromArgb(255,
                Convert.ToByte(hex.Substring(0, 2), 16),
                Convert.ToByte(hex.Substring(2, 2), 16),
                Convert.ToByte(hex.Substring(4, 2), 16));
        }
        return Color.FromArgb(255, 197, 160, 70);
    }

    public void Render3D()
    {
        Children.Clear();

        double cx = Width / 2;
        double cy = Height / 2;
        double radius = Math.Min(Width, Height) * 0.40;
        double thickness = radius * 0.28;
        double camDist = 350.0;

        Color baseColor = IsUnlocked ? ParseHex(MetalHex) : ParseHex("#3E4B52");
        Color darkRimColor = Color.FromArgb(255, (byte)(baseColor.R * 0.42), (byte)(baseColor.G * 0.42), (byte)(baseColor.B * 0.42));
        Color specularColor = IsUnlocked
            ? Color.FromArgb(255,
                (byte)Math.Min(255, (baseColor.R * 0.55 + AtmosphereColor.R * 0.45)),
                (byte)Math.Min(255, (baseColor.G * 0.55 + AtmosphereColor.G * 0.45)),
                (byte)Math.Min(255, (baseColor.B * 0.55 + AtmosphereColor.B * 0.45)))
            : ParseHex("#55646E");

        const int Segments = 24;
        var frontPts = new Windows.Foundation.Point[Segments];
        var backPts = new Windows.Foundation.Point[Segments];
        var frontZ = new double[Segments];
        var backZ = new double[Segments];

        double cosY = Math.Cos(yaw), sinY = Math.Sin(yaw);
        double cosP = Math.Cos(pitch), sinP = Math.Sin(pitch);

        void Project(double x, double y, double z, out double sx, out double sy, out double sz)
        {
            double x1 = x * cosY + z * sinY;
            double z1 = -x * sinY + z * cosY;
            double y2 = y * cosP - z1 * sinP;
            double z2 = y * sinP + z1 * cosP;
            double s = camDist / (camDist + z2);
            sx = cx + x1 * s;
            sy = cy + y2 * s;
            sz = z2;
        }

        for (int i = 0; i < Segments; i++)
        {
            double a = 2.0 * Math.PI * i / Segments;
            double px = Math.Cos(a) * radius;
            double py = Math.Sin(a) * radius;

            Project(px, py, thickness * 0.5, out double fx, out double fy, out double fz);
            frontPts[i] = new Windows.Foundation.Point(fx, fy);
            frontZ[i] = fz;

            Project(px, py, -thickness * 0.5, out double bx, out double by, out double bz);
            backPts[i] = new Windows.Foundation.Point(bx, by);
            backZ[i] = bz;
        }

        double fnz = cosY * cosP;
        bool frontVisible = fnz >= 0;

        // Render back face if facing camera
        if (!frontVisible)
        {
            var backPoly = new Polygon
            {
                Fill = new LinearGradientBrush
                {
                    StartPoint = new Windows.Foundation.Point(0, 0),
                    EndPoint = new Windows.Foundation.Point(1, 1),
                    GradientStops =
                    {
                        new GradientStop { Color = darkRimColor, Offset = 0 },
                        new GradientStop { Color = baseColor, Offset = 1 }
                    }
                },
                Stroke = new SolidColorBrush(darkRimColor),
                StrokeThickness = 1
            };
            foreach (var pt in backPts) backPoly.Points.Add(pt);
            Children.Add(backPoly);
        }

        // Render cylindrical rim segments
        for (int i = 0; i < Segments; i++)
        {
            int next = (i + 1) % Segments;
            double aMid = 2.0 * Math.PI * (i + 0.5) / Segments;
            double rnz = -Math.Cos(aMid) * sinY * cosP + Math.Sin(aMid) * sinP;

            if (rnz >= -0.05)
            {
                var rimQuad = new Polygon { StrokeThickness = 0.5 };
                rimQuad.Points.Add(frontPts[i]);
                rimQuad.Points.Add(frontPts[next]);
                rimQuad.Points.Add(backPts[next]);
                rimQuad.Points.Add(backPts[i]);

                double rimLight = Math.Max(0.2, Math.Min(1.0, 0.4 + 0.6 * rnz));
                Color rimShade = Color.FromArgb(255,
                    (byte)(baseColor.R * rimLight * 0.75 + specularColor.R * (1 - rimLight) * 0.25),
                    (byte)(baseColor.G * rimLight * 0.75 + specularColor.G * (1 - rimLight) * 0.25),
                    (byte)(baseColor.B * rimLight * 0.75 + specularColor.B * (1 - rimLight) * 0.25));

                rimQuad.Fill = new SolidColorBrush(rimShade);
                rimQuad.Stroke = new SolidColorBrush(darkRimColor);
                Children.Add(rimQuad);
            }
        }

        // Render front face with bevel and embossed symbol
        if (frontVisible)
        {
            var frontPoly = new Polygon
            {
                Fill = new LinearGradientBrush
                {
                    StartPoint = new Windows.Foundation.Point(0.2 - sinY * 0.3, 0.2 - sinP * 0.3),
                    EndPoint = new Windows.Foundation.Point(0.8 + sinY * 0.3, 0.8 + sinP * 0.3),
                    GradientStops =
                    {
                        new GradientStop { Color = specularColor, Offset = 0 },
                        new GradientStop { Color = baseColor, Offset = 0.55 },
                        new GradientStop { Color = darkRimColor, Offset = 1.0 }
                    }
                },
                Stroke = new SolidColorBrush(darkRimColor),
                StrokeThickness = 1.2
            };
            foreach (var pt in frontPts) frontPoly.Points.Add(pt);
            Children.Add(frontPoly);

            // Inner Bevel Ring
            var innerPoly = new Polygon
            {
                Stroke = new SolidColorBrush(Color.FromArgb(120, specularColor.R, specularColor.G, specularColor.B)),
                StrokeThickness = Math.Max(1.0, radius * 0.035),
                Fill = new SolidColorBrush(Color.FromArgb(40, baseColor.R, baseColor.G, baseColor.B))
            };
            for (int i = 0; i < Segments; i++)
            {
                double a = 2.0 * Math.PI * i / Segments;
                double px = Math.Cos(a) * (radius * 0.82);
                double py = Math.Sin(a) * (radius * 0.82);
                Project(px, py, thickness * 0.55, out double fx, out double fy, out _);
                innerPoly.Points.Add(new Windows.Foundation.Point(fx, fy));
            }
            Children.Add(innerPoly);

            // Embossed Roman Numeral / Symbol on front face
            Project(0, 0, thickness * 0.6, out double sx, out double sy, out _);
            double fontSize = Math.Max(10, radius * 0.65);

            var symbolShadow = new TextBlock
            {
                Text = Symbol,
                FontFamily = new FontFamily("Georgia"),
                FontWeight = Microsoft.UI.Text.FontWeights.Bold,
                FontSize = fontSize,
                Foreground = new SolidColorBrush(darkRimColor)
            };
            SetLeft(symbolShadow, sx - (fontSize * 0.32 * Symbol.Length) + 1.2);
            SetTop(symbolShadow, sy - (fontSize * 0.58) + 1.2);
            Children.Add(symbolShadow);

            var symbolText = new TextBlock
            {
                Text = Symbol,
                FontFamily = new FontFamily("Georgia"),
                FontWeight = Microsoft.UI.Text.FontWeights.Bold,
                FontSize = fontSize,
                Foreground = new SolidColorBrush(IsUnlocked ? Color.FromArgb(245, 255, 255, 250) : ParseHex("#87979F"))
            };
            SetLeft(symbolText, sx - (fontSize * 0.32 * Symbol.Length));
            SetTop(symbolText, sy - (fontSize * 0.58));
            Children.Add(symbolText);
        }
    }
}
}
