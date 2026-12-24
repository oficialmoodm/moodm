using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Imaging;
using Moodm.Core;
using System.IO;
using System.Text.Json;
using Windows.UI;

namespace Moodm_App;

public sealed partial class MainWindow
{
    private static readonly string[] SettingsSections = ["General", "Apariencia", "Seguimiento", "Spotify", "Reproducción", "Ubicación", "Social", "Privacidad", "Datos", "Sincronización", "Notificaciones", "Medallas", "Perfil", "Cuenta", "Seguridad", "Avanzado", "Acerca de"];

    private void SettingsV2()
    {
        Heading("Configuración", "Cómo quieres que Moodm funcione.");
        var shell = new Grid { ColumnSpacing = 22 };
        shell.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(185) });
        shell.ColumnDefinitions.Add(new ColumnDefinition());
        var side = V(3);
        var search = new TextBox { PlaceholderText = "Buscar configuración…", Margin = new Thickness(0,0,0,10) };
        side.Children.Add(search);
        var sideButtons = new List<(string Name, Button Button)>();
        foreach (var section in SettingsSections) {
            var target = section;
            var button = Btn(section, () => { settingsTab = target; Render(); });
            button.HorizontalAlignment = HorizontalAlignment.Stretch;
            button.HorizontalContentAlignment = HorizontalAlignment.Left;
            button.Background = Brush(settingsTab == section ? "#2A3438" : "#0B1011");
            button.BorderThickness = new Thickness(0);
            side.Children.Add(button);
            sideButtons.Add((section,button));
        }
        search.TextChanged += (_, _) => { foreach (var item in sideButtons) item.Button.Visibility = item.Name.Contains(search.Text.Trim(), StringComparison.OrdinalIgnoreCase) ? Visibility.Visible : Visibility.Collapsed; };
        shell.Children.Add(side);
        var content = V(16, Txt(settingsTab, 24, serif: true)); Grid.SetColumn(content, 1); shell.Children.Add(content);
        Page.Children.Add(shell);
        switch (settingsTab) {
            case "General": GeneralSettingsV2(content); break;
            case "Apariencia": AppearanceSettingsV2(content); break;
            case "Seguimiento": TrackingSettingsV2(content); break;
            case "Social": SocialSettingsV2(content); break;
            case "Privacidad": PrivacySettingsV2(content); break;
            case "Datos": DataSettingsV2(content); break;
            case "Perfil": EditProfileSettingsV2(content); break;
            case "Cuenta": AccountSettingsIn(content); break;
            case "Spotify": content.Children.Add(Unavailable("Spotify", "La conexión OAuth aún no está registrada. La detección de Spotify Desktop funciona mediante las sesiones multimedia de Windows.")); break;
            case "Reproducción": content.Children.Add(Unavailable("Reproducción", "Moodm no reproduce audio directamente. Los controles remotos de Spotify estarán disponibles cuando la conexión OAuth esté configurada.")); break;
            case "Ubicación": content.Children.Add(Unavailable("Ubicación", "El registro de lugares aún no está activo. Moodm no solicita GPS ni publica coordenadas.")); break;
            case "Sincronización": content.Children.Add(Unavailable("Sincronización", "Moodm Cloud sincronizará tus datos cuando esté activo. El historial se mantiene guardado de forma privada en tu equipo.")); break;
            case "Notificaciones": content.Children.Add(Unavailable("Notificaciones", "Los avisos de medallas, seguidores y actualizaciones estarán disponibles cuando sus servicios estén activos.")); break;
            case "Medallas": content.Children.Add(Card(V(12, Txt("Tu colección", 17, serif: true), Txt($"{Achievements.Evaluate(AllRows).Count(a => a.Unlocked)} medallas desbloqueadas desde tus escuchas locales.", 13), Link("Ver medallas →", () => { profileTab = "Medallas"; Navigate("Perfil"); })))); break;
            case "Seguridad": content.Children.Add(Card(V(12, Txt("Acceso a la cuenta", 17, serif: true), Txt(account.SignedIn ? "Sesión iniciada con " + account.Email : "Sin sesión de Moodm Cloud", 13), account.SignedIn ? Btn("Cambiar contraseña", () => ShowAuth("password")) : Btn("Iniciar sesión", () => ShowAuth("login"))))); break;
            case "Avanzado": AdvancedSettingsV2(content); break;
            default: content.Children.Add(Card(V(10, Txt("moodm. v6.0.4", 25, serif: true), Txt("Experiencia de escucha y memoria musical para Windows", 13), Txt("Tu música y estadísticas se procesan y almacenan en este equipo.", 12, "#9DA7AB")))); break;
        }
    }

    private void GeneralSettingsV2(StackPanel content)
    {
        content.Children.Add(Card(V(13, Txt("En este equipo", 17, serif: true), Txt("Moodm registra lo que tus aplicaciones comparten con los controles multimedia de Windows.", 13, "#9DA7AB"), Split(Txt("Seguimiento musical", 13), Btn(snapshot?.Tracking == true ? "Pausar" : "Reanudar", () => _ = Command(snapshot?.Tracking == true ? "pause-tracking" : "resume-tracking"))), Divider(), Txt("Idioma y apariencia se guardan en este equipo.", 12, "#9DA7AB"))));
        content.Children.Add(Link("Abrir Apariencia →", () => { settingsTab = "Apariencia"; Render(); }));
    }

    private void AppearanceSettingsV2(StackPanel content)
    {
        var theme = new ComboBox { Width = 170, ItemsSource = new[] { "Oscuro", "Claro" }, SelectedIndex = uiTheme == "Claro" ? 1 : 0 };
        theme.SelectionChanged += (_, _) => { var value = theme.SelectedIndex == 1 ? "Claro" : "Oscuro"; if (value != uiTheme) { uiTheme = value; SavePreferences(); } };
        var language = new ComboBox { Width = 170, ItemsSource = new[] { "Español", "English", "Português" }, SelectedItem = uiLanguage };
        language.SelectionChanged += (_, _) => { if (language.SelectedItem is string value && value != uiLanguage) { uiLanguage = value; SavePreferences(); } };
        content.Children.Add(Card(V(14, Split(Txt("Tema", 14), theme), Divider(), Split(Txt("Idioma", 14), language), Txt("El tema y el idioma se aplican de inmediato y se conservan al reiniciar.", 12, "#9DA7AB"))));
    }

    private void TrackingSettingsV2(StackPanel content)
    {
        content.Children.Add(Card(V(14, Txt(snapshot?.Tracking == true ? "Seguimiento activo" : "Seguimiento pausado", 15, snapshot?.Tracking == true ? "#9FCBB0" : "#D7B779"), Txt("Las pausas, cambios de canción y repeticiones estimadas se guardan en tu historial local.", 13, "#9DA7AB"), Split(Txt("Detector multimedia", 14), Btn(snapshot?.Tracking == true ? "Pausar seguimiento" : "Reanudar seguimiento", () => _ = Command(snapshot?.Tracking == true ? "pause-tracking" : "resume-tracking"))), Divider(), Txt("Fuente actual", 12, "#9DA7AB"), Txt(snapshot?.Current is { } current ? SourceName(current.Source) + " · " + current.Title : "Sin reproducción detectada", 13), Link("Revisar y excluir sesiones →", () => Navigate("Actividad")))));
        content.Children.Add(Txt("Para dejar el agente en segundo plano, cierra la ventana. Usa «Detener detector» si quieres cerrar ambos procesos.", 12, "#8799A1"));
        content.Children.Add(Link("Detener detector y cerrar Moodm", async () => { try { await Query("stop"); } catch { } Close(); }));
    }

    private void SocialSettingsV2(StackPanel content)
    {
        content.Children.Add(Card(V(10, Txt("Publicación desactivada", 16, serif: true), Txt("Estas preferencias se guardan localmente. Ningún dato se publica hasta que actives y conectes el servicio social.", 12, "#9DA7AB"))));
        var visibility = new ComboBox { Width = 170, ItemsSource = new[] { "Privado", "Seguidores", "Público" }, SelectedItem = socialPrivacy.Visibility };
        visibility.SelectionChanged += (_, _) => { if (visibility.SelectedItem is string value && value != socialPrivacy.Visibility) { socialPrivacy = socialPrivacy with { Visibility = value }; SaveSocialPreferences(); } };
        var fields = V(5, Split(Txt("Quién podría ver el perfil", 13), visibility), Divider());
        AddPrivacySwitch(fields, "Estadísticas", socialPrivacy.ShowStats, value => socialPrivacy = socialPrivacy with { ShowStats = value });
        AddPrivacySwitch(fields, "Tiempo escuchado", socialPrivacy.ShowListeningTime, value => socialPrivacy = socialPrivacy with { ShowListeningTime = value });
        AddPrivacySwitch(fields, "Canciones", socialPrivacy.ShowTracks, value => socialPrivacy = socialPrivacy with { ShowTracks = value });
        AddPrivacySwitch(fields, "Artistas", socialPrivacy.ShowArtists, value => socialPrivacy = socialPrivacy with { ShowArtists = value });
        AddPrivacySwitch(fields, "Álbumes", socialPrivacy.ShowAlbums, value => socialPrivacy = socialPrivacy with { ShowAlbums = value });
        AddPrivacySwitch(fields, "Géneros", socialPrivacy.ShowGenres, value => socialPrivacy = socialPrivacy with { ShowGenres = value });
        AddPrivacySwitch(fields, "Favoritos", socialPrivacy.ShowFavorites, value => socialPrivacy = socialPrivacy with { ShowFavorites = value });
        AddPrivacySwitch(fields, "Medallas", socialPrivacy.ShowAchievements, value => socialPrivacy = socialPrivacy with { ShowAchievements = value });
        AddPrivacySwitch(fields, "Actividad reciente", socialPrivacy.ShowActivity, value => socialPrivacy = socialPrivacy with { ShowActivity = value });
        AddPrivacySwitch(fields, "Música actual", socialPrivacy.ShowCurrentMusic, value => socialPrivacy = socialPrivacy with { ShowCurrentMusic = value });
        content.Children.Add(Card(fields));
        content.Children.Add(Btn("Previsualizar datos visibles", ShowPublicPreview));
        content.Children.Add(Btn("Guardar perfil en Moodm Social", () => _ = PublishProfile()));
        content.Children.Add(Txt("Este botón envía únicamente el resumen de la vista pública. No sube sesiones individuales.", 11, "#9DA7AB"));
        content.Children.Add(Txt("La ubicación exacta y los lugares privados nunca se incluyen en este perfil.", 12, "#9DA7AB"));
    }

    private void AddPrivacySwitch(StackPanel parent, string title, bool current, Action<bool> change)
    {
        var toggle = new ToggleSwitch { IsOn = current, OnContent = "", OffContent = "", HorizontalAlignment = HorizontalAlignment.Right };
        toggle.Toggled += (_, _) => { if (toggle.IsOn == current) return; change(toggle.IsOn); SaveSocialPreferences(); };
        parent.Children.Add(Split(Txt(title, 13), toggle));
    }

    private void PrivacySettingsV2(StackPanel content)
    {
        content.Children.Add(Card(V(13, Txt("Local", 18, serif: true), Txt("Historial completo, estadísticas, favoritos, foto y preferencias se guardan en este PC.", 13, "#9DA7AB"), Divider(), Txt("Cloud", 18, serif: true), Txt("La sincronización aún no está activa. No se envían escuchas ni perfiles públicos.", 13, "#9DA7AB"), Divider(), Txt("Ubicación", 18, serif: true), Txt("Moodm no solicita ubicación ni publica lugares frecuentes.", 13, "#9DA7AB"))));
        content.Children.Add(Link("Revisar la futura vista pública →", ShowPublicPreview));
    }

    private void DataSettingsV2(StackPanel content)
    {
        content.Children.Add(Card(V(13, Txt("Tu archivo musical", 18, serif: true), Txt($"{library.Sessions.Count} sesiones terminadas · {library.Favorites.Count} canciones favoritas", 13), Divider(), Btn("Exportar historial CSV", () => _ = Export()), Btn("Abrir carpeta de datos", OpenFolder), Txt(DataRoot, 11, "#8D9CA2"))));
    }

    private void EditProfileSettingsV2(StackPanel content)
    {
        var currentAccent = string.IsNullOrWhiteSpace(identity.AccentColor) ? "#8ACEA3" : identity.AccentColor;
        var currentRole = string.IsNullOrWhiteSpace(identity.TitleBadge) ? "Melómano" : identity.TitleBadge;

        // Live preview header card
        var previewBanner = new Grid { Height = 110, CornerRadius = new CornerRadius(8, 8, 0, 0) };
        if (!string.IsNullOrWhiteSpace(bannerImagePath) && File.Exists(bannerImagePath)) {
            previewBanner.Children.Add(new Image { Source = new BitmapImage(new Uri(bannerImagePath)), Stretch = Stretch.UniformToFill });
        } else {
            previewBanner.Background = new LinearGradientBrush {
                StartPoint = new Windows.Foundation.Point(0, 0),
                EndPoint = new Windows.Foundation.Point(1, 1),
                GradientStops = {
                    new GradientStop { Color = ColorOf("#0B1820"), Offset = 0 },
                    new GradientStop { Color = ColorOf(currentAccent), Offset = 0.5 },
                    new GradientStop { Color = ColorOf("#141A1C"), Offset = 1 }
                }
            };
        }
        previewBanner.Children.Add(new Border {
            Background = new LinearGradientBrush {
                StartPoint = new Windows.Foundation.Point(0, 0),
                EndPoint = new Windows.Foundation.Point(0, 1),
                GradientStops = {
                    new GradientStop { Color = Color.FromArgb(20, 0, 0, 0), Offset = 0 },
                    new GradientStop { Color = Color.FromArgb(190, 10, 14, 16), Offset = 1 }
                }
            }
        });

        var previewAvatar = new Border {
            Width = 72, Height = 72, CornerRadius = new CornerRadius(36),
            BorderThickness = new Thickness(3), BorderBrush = Brush(currentAccent),
            Margin = new Thickness(16, -36, 0, 0),
            Child = Artwork(profileImagePath, "Foto de perfil", 66, true)
        };

        var previewCard = Card(V(0,
            previewBanner,
            new Grid {
                Padding = new Thickness(16, 0, 16, 14),
                Children = {
                    V(8,
                        Split(previewAvatar, H(8,
                            Btn("Subir banner", async () => { await ChooseBannerImage(); Render(); }),
                            Btn("Cambiar foto", async () => { await ChooseProfileImage(); Render(); })
                        )),
                        Txt("Estudio de personalización · Vista en vivo de tu perfil", 12, "#9DA7AB")
                    )
                }
            }
        ), 0);
        content.Children.Add(previewCard);

        // Banner and Theme Controls
        var bannerActions = H(8);
        if (!string.IsNullOrWhiteSpace(bannerImagePath) && File.Exists(bannerImagePath)) {
            bannerActions.Children.Add(Btn("Quitar imagen y usar tema", () => {
                try { if (File.Exists(BannerImageFile)) File.Delete(BannerImageFile); } catch {}
                bannerImagePath = null;
                Render();
            }));
        }

        // Color Presets for Banner & Accent

        var themePalette = H(8);
        foreach (var (pName, pCol) in new[] {
            ("Moodm Jade", "#8ACEA3"),
            ("Cyan Neón", "#38BDF8"),
            ("Ámbar Sunset", "#F59E0B"),
            ("Amatista", "#A855F7"),
            ("Rosa Neón", "#F43F5E"),
            ("Esmeralda", "#10B981")
        }) {
            var colHex = pCol;
            var chip = new Button {
                Content = H(6,
                    new Border { Width = 12, Height = 12, CornerRadius = new CornerRadius(6), Background = Brush(colHex) },
                    Txt(pName, 11, currentAccent == colHex ? "#F2F2EF" : "#9DA7AB")
                ),
                Background = Brush(currentAccent == colHex ? "#243236" : "#141C1E"),
                BorderBrush = Brush(currentAccent == colHex ? colHex : "#2B373D"),
                BorderThickness = new Thickness(1),
                Padding = new Thickness(10, 5, 10, 5)
            };
            chip.Click += (_, _) => {
                identity = identity with { AccentColor = colHex };
                SaveSocialPreferences();
            };
            themePalette.Children.Add(chip);
        }

        content.Children.Add(Card(V(10,
            Txt("Paleta de color y ambientación del perfil", 15, serif: true),
            Txt("Define la atmósfera que enmarca tu banner, insignia de rol y borde de avatar.", 12, "#9DA7AB"),
            themePalette,
            bannerActions
        )));

        // Profile Role Badge
        var roles = new[] { "Melómano", "Explorador Ecléctico", "Audiófilo Nocturno", "Coleccionista de Vinilos", "Curador Musical", "Oyente Devoto", "Buscador de Novedades" };
        var roleSelector = new ComboBox { Width = 260, ItemsSource = roles, SelectedItem = currentRole };

        // Form Fields
        var name = new TextBox { Header = "Nombre en pantalla", Text = localName, MaxLength = 50 };
        var username = new TextBox { Header = "Nombre de usuario", Text = identity.Username, MaxLength = 31, PlaceholderText = "tu @usuario único" };
        var availability = Txt("Puedes usar cualquier nombre que no esté ocupado (letras, acentos, números, puntos, guiones, emojis…).", 11, "#9DA7AB");
        var favGenre = new TextBox { Header = "Género musical insignia", Text = identity.FavoriteGenre, MaxLength = 40, PlaceholderText = "ej. Rock & Alternativo, Lo-Fi, Pop..." };
        var bio = new TextBox { Header = "Biografía musical", Text = identity.Bio, MaxLength = 160, AcceptsReturn = true, Height = 64 };
        var country = new TextBox { Header = "Ciudad o país (opcional)", Text = identity.Country, MaxLength = 60 };

        var checkVersion = 0;
        username.TextChanged += async (_, _) => {
            var version = ++checkVersion;
            var handle = NormalizeUsername(username.Text);
            var formatError = UsernameFormatError(handle);
            if (formatError is not null) { availability.Text = formatError; availability.Foreground = Brush("#D8AE92"); return; }
            if (handle == identity.Username) { availability.Text = "@" + handle + " es tu nombre actual."; availability.Foreground = Brush("#9FCBB0"); return; }
            if (!account.SignedIn) { availability.Text = "@" + handle + " · se comprobará al iniciar sesión y publicar."; availability.Foreground = Brush("#9DA7AB"); return; }
            availability.Text = "Comprobando @" + handle + "…"; availability.Foreground = Brush("#9DA7AB");
            await Task.Delay(450);
            if (version != checkVersion) return;
            var (ok, reason) = await CheckUsernameAvailable(handle);
            if (version != checkVersion) return;
            availability.Text = ok ? "@" + handle + " está disponible." : (reason ?? ("@" + handle + " ya está ocupado."));
            availability.Foreground = Brush(ok ? "#9FCBB0" : "#D8AE92");
        };

        content.Children.Add(Card(V(13,
            Txt("Información pública y presentación", 16, serif: true),
            name,
            username,
            availability,
            Split(Txt("Insignia de rol musical", 13), roleSelector),
            favGenre,
            bio,
            country,
            H(12,
                Btn("Guardar perfil", async () => {
                    var handle = NormalizeUsername(username.Text);
                    if (handle.Length > 0 && UsernameFormatError(handle) is { } formatError) { ShowNotice(formatError); return; }
                    if (handle.Length > 0 && handle != identity.Username && account.SignedIn)
                    {
                        var (ok, reason) = await CheckUsernameAvailable(handle);
                        if (!ok) { ShowNotice(reason ?? "@" + handle + " ya está ocupado. Elige otro nombre."); return; }
                    }
                    try {
                        Directory.CreateDirectory(DataRoot);
                        File.WriteAllText(profileFile + ".tmp", JsonSerializer.Serialize(name.Text.Trim()));
                        File.Move(profileFile + ".tmp", profileFile, true);
                        localName = name.Text.Trim();
                        ProfileName.Text = string.IsNullOrEmpty(localName) ? "Tu perfil" : localName;
                        var selRole = roleSelector.SelectedItem as string ?? currentRole;
                        identity = identity with {
                            Username = handle,
                            Bio = bio.Text.Trim(),
                            Country = country.Text.Trim(),
                            TitleBadge = selRole,
                            FavoriteGenre = favGenre.Text.Trim(),
                            BannerPath = bannerImagePath ?? ""
                        };
                        SaveSocialPreferences();
                        ShowNotice(handle.Length > 0 ? "Perfil guardado como @" + handle + "." : "Perfil guardado en este equipo.");
                    }
                    catch { ShowNotice("No se pudo guardar el perfil."); }
                }),
                Btn("Vista pública", ShowPublicPreview)
            )
        )));

        content.Children.Add(Link("Volver a mi perfil →", () => Navigate("Perfil")));
    }

    // Same rules as the Moodm Social server: any name is valid except empty ones, names with spaces
    // or characters that break @handles/URLs. The only real restriction is that the name is not taken.
    private static string NormalizeUsername(string? value) =>
        (value ?? "").Trim().TrimStart('@').Normalize(System.Text.NormalizationForm.FormC).ToLowerInvariant();

    private static string? UsernameFormatError(string handle)
    {
        if (handle.Length == 0) return "Escribe un nombre de usuario.";
        if (System.Globalization.StringInfo.ParseCombiningCharacters(handle).Length > 30) return "El nombre de usuario admite hasta 30 caracteres.";
        if (handle.Any(c => char.IsWhiteSpace(c) || char.IsControl(c) || "/\\?#%@<>\"'`".Contains(c))) return "El nombre de usuario no puede contener espacios ni los caracteres / \\ ? # % @ < > \" ' `.";
        return null;
    }

    private async Task<(bool Available, string? Reason)> CheckUsernameAvailable(string handle)
    {
        try
        {
            var result = await new SocialClient(account).Request("social/username-available?u=" + Uri.EscapeDataString(handle));
            var ok = result.TryGetProperty("available", out var a) && a.GetBoolean();
            var reason = result.TryGetProperty("reason", out var r) && r.ValueKind == System.Text.Json.JsonValueKind.String ? r.GetString() : null;
            return (ok, reason);
        }
        catch
        {
            // Offline: let the user save locally; the server will still reject a taken name when publishing.
            return (true, null);
        }
    }

    private void AccountSettingsIn(StackPanel content)
    {
        var before = Page.Children.Count;
        AccountSettings();
        while (Page.Children.Count > before) { var child = Page.Children[before]; Page.Children.RemoveAt(before); content.Children.Add(child); }
    }

    private void AdvancedSettingsV2(StackPanel content)
    {
        content.Children.Add(Card(V(12, Txt("Motor multimedia", 17, serif: true), Txt("Windows Media Sessions", 13), Split(Txt("Detector", 12), Txt(connectionFailed ? "Sin conexión" : "Conectado", 12, connectionFailed ? "#D7B779" : "#9FCBB0")), Split(Txt("Fuente actual", 12), Txt(snapshot?.Current is { } s ? SourceName(s.Source) : "Ninguna", 12)), Split(Txt("Almacenamiento local", 12), Txt(snapshot?.DatabasePath ?? "Pendiente", 11, "#9DA7AB")))));
    }

    private static Border Divider() => new() { Height = 1, Background = Brush("#293439") };
    private UIElement Unavailable(string title, string detail) => Card(V(12, Txt(title, 18, serif: true), Txt(detail, 13, "#9DA7AB")));
}
