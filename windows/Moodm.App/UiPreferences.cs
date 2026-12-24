using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Imaging;
using System.IO;
using System.Text.Json;

namespace Moodm_App;

public sealed partial class MainWindow
{
    private sealed record Preferences(string Theme, string Language);
    private string uiTheme = "Oscuro", uiLanguage = "Español";
    private string PreferencesFile => Path.Combine(DataRoot, "preferences.json");
    private string ProfileImageFile => Path.Combine(DataRoot, "profile-photo.png");
    private string BannerImageFile => Path.Combine(DataRoot, "profile-banner.jpg");
    private string? profileImagePath;
    private string? bannerImagePath;

    private void LoadPreferences()
    {
        try {
            if (File.Exists(PreferencesFile)) {
                var value = JsonSerializer.Deserialize<Preferences>(File.ReadAllText(PreferencesFile));
                if (value?.Theme is "Oscuro" or "Claro") uiTheme = value.Theme;
                if (value?.Language is "Español" or "English" or "Português") uiLanguage = value.Language;
            }
        } catch { }
        profileImagePath = File.Exists(ProfileImageFile) ? ProfileImageFile : null;
        bannerImagePath = File.Exists(BannerImageFile) ? BannerImageFile : null;
        ApplyPreferences(false);
    }

    private void SavePreferences()
    {
        Directory.CreateDirectory(DataRoot);
        var temporary = PreferencesFile + ".tmp";
        File.WriteAllText(temporary, JsonSerializer.Serialize(new Preferences(uiTheme, uiLanguage)));
        File.Move(temporary, PreferencesFile, true);
        ApplyPreferences(true);
    }

    private void ApplyPreferences(bool redraw)
    {
        LightTheme = uiTheme == "Claro";
        ActiveLanguage = uiLanguage;
        Root.RequestedTheme = LightTheme ? ElementTheme.Light : ElementTheme.Dark;
        Root.Background = Brush("#090D0E");
        if (Root.Children.Count > 0 && Root.Children[0] is Grid sidebar) {
            sidebar.Background = Brush("#0B1011");
            sidebar.BorderBrush = Brush("#202729");
        }
        foreach (var (key, color) in new[] {
            ("ControlFillColorDefaultBrush", "#171D1F"), ("ControlFillColorSecondaryBrush", "#252D30"),
            ("ControlStrokeColorDefaultBrush", "#30393B"), ("TextControlBackground", "#151B1D"),
            ("TextControlForeground", "#F2F2EF")
        }) if (Root.Resources.TryGetValue(key, out var current) && current is SolidColorBrush brush) brush.Color = ColorOf(color);
        BrandName.Foreground = Brush("#F2F2EF");
        ProfileName.Foreground = Brush("#F2F2EF");
        ProfileAvatar.Content = Artwork(profileImagePath, "Foto de perfil", 32, true);
        if (redraw) Render();
    }

    private async Task ChooseProfileImage()
    {
        try {
            var picker = new Windows.Storage.Pickers.FileOpenPicker();
            picker.FileTypeFilter.Add(".png"); picker.FileTypeFilter.Add(".jpg"); picker.FileTypeFilter.Add(".jpeg");
            WinRT.Interop.InitializeWithWindow.Initialize(picker, WinRT.Interop.WindowNative.GetWindowHandle(this));
            var selected = await picker.PickSingleFileAsync();
            if (selected is null) return;
            var properties = await selected.GetBasicPropertiesAsync();
            if (properties.Size > 5_000_000) { ShowNotice("Elige una imagen menor de 5 MB."); return; }
            Directory.CreateDirectory(DataRoot);
            var temporary = ProfileImageFile + ".tmp";
            await using (var input = await selected.OpenStreamForReadAsync())
            await using (var output = File.Create(temporary)) await input.CopyToAsync(output);
            File.Move(temporary, ProfileImageFile, true);
            profileImagePath = ProfileImageFile;
            ProfileAvatar.Content = Artwork(profileImagePath, "Foto de perfil", 32, true);
            Render();
        } catch { ShowNotice("No se pudo guardar la foto de perfil."); }
    }

    private async Task ChooseBannerImage()
    {
        try {
            var picker = new Windows.Storage.Pickers.FileOpenPicker();
            picker.FileTypeFilter.Add(".jpg"); picker.FileTypeFilter.Add(".jpeg"); picker.FileTypeFilter.Add(".png");
            WinRT.Interop.InitializeWithWindow.Initialize(picker, WinRT.Interop.WindowNative.GetWindowHandle(this));
            var selected = await picker.PickSingleFileAsync();
            if (selected is null) return;
            var properties = await selected.GetBasicPropertiesAsync();
            if (properties.Size > 10_000_000) { ShowNotice("Elige una imagen menor de 10 MB."); return; }
            Directory.CreateDirectory(DataRoot);
            var temporary = BannerImageFile + ".tmp";
            await using (var input = await selected.OpenStreamForReadAsync())
            await using (var output = File.Create(temporary)) await input.CopyToAsync(output);
            File.Move(temporary, BannerImageFile, true);
            bannerImagePath = BannerImageFile;
            Render();
            ShowNotice("Banner de perfil actualizado.");
        } catch { ShowNotice("No se pudo guardar el banner."); }
    }

    private static bool LightTheme;
    private static string ActiveLanguage = "Español";
    private static readonly Dictionary<string, (string En, string Pt)> Translations = new() {
        ["Inicio"]=("Home","Início"), ["Actividad"]=("Activity","Atividade"), ["Biblioteca"]=("Library","Biblioteca"),
        ["Estadísticas"]=("Statistics","Estatísticas"), ["Explorar"]=("Explore","Explorar"), ["Historias"]=("Stories","Histórias"),
        ["Configuración"]=("Settings","Configurações"), ["Resumen"]=("Overview","Resumo"), ["Tiempo"]=("Time","Tempo"),
        ["Géneros"]=("Genres","Gêneros"), ["Artistas"]=("Artists","Artistas"), ["Álbumes"]=("Albums","Álbuns"),
        ["Canciones"]=("Songs","Músicas"), ["Favoritos"]=("Favorites","Favoritos"), ["Comparativas"]=("Compare","Comparativos"),
        ["General"]=("General","Geral"), ["Seguimiento"]=("Tracking","Monitoramento"), ["Privacidad"]=("Privacy","Privacidade"),
        ["Datos"]=("Data","Dados"), ["Perfil"]=("Profile","Perfil"), ["Cuenta"]=("Account","Conta"),
        ["Apariencia"]=("Appearance","Aparência"), ["Tema"]=("Theme","Tema"), ["Idioma"]=("Language","Idioma"),
        ["Oscuro"]=("Dark","Escuro"), ["Claro"]=("Light","Claro"), ["Foto de perfil"]=("Profile photo","Foto do perfil"),
        ["Cambiar foto"]=("Change photo","Alterar foto"), ["Guardar perfil"]=("Save profile","Salvar perfil"),
        ["Esta semana"]=("This week","Esta semana"), ["Hoy"]=("Today","Hoje"), ["Semana"]=("Week","Semana"),
        ["Mes"]=("Month","Mês"), ["Año"]=("Year","Ano"), ["Todo"]=("All","Tudo"),
        ["Tiempo escuchado"]=("Listening time","Tempo ouvido"), ["Reproducciones"]=("Plays","Reproduções"),
        ["Artistas escuchados"]=("Artists","Artistas"), ["Álbumes escuchados"]=("Albums","Álbuns"),
        ["Tiempo por día"]=("Time by day","Tempo por dia"), ["Tiempo por hora"]=("Time by hour","Tempo por hora"),
        ["Tiempo por aplicación"]=("Time by app","Tempo por aplicativo"), ["Evolución"]=("Evolution","Evolução"),
        ["Género principal este mes"]=("Top genre this month","Gênero principal deste mês"),
        ["Tu música, con contexto."]=("Your music, in context.","Sua música, com contexto."),
        ["Toda tu música, en un solo lugar."]=("All your music, in one place.","Toda sua música em um só lugar."),
        ["Descubre cómo suenas."]=("Discover your listening.","Descubra como você ouve."),
        ["Escuchado recientemente"]=("Recently listened","Ouvido recentemente"),
        ["Sin clasificar"]=("Unclassified","Sem classificação")
        , ["Sin comparación anterior"]=("No previous period to compare","Sem período anterior para comparar")
        , ["Duración"]=("Duration","Duração"), ["Título"]=("Title","Título"), ["Artista"]=("Artist","Artista")
        , ["Álbum"]=("Album","Álbum")
        , ["Ordenar por"]=("Sort by","Ordenar por"), ["Por tiempo escuchado"]=("By listening time","Por tempo ouvido")
        , ["Distribución"]=("Distribution","Distribuição"), ["Géneros por tiempo"]=("Genres by time","Gêneros por tempo")
        , ["Sin tiempo registrado"]=("No listening time yet","Sem tempo registrado")
        , ["Perfil local"]=("Local profile","Perfil local"), ["Tu espacio"]=("Your space","Seu espaço")
        , ["Seguimiento musical"]=("Music tracking","Monitoramento musical")
        , ["Pausar seguimiento"]=("Pause tracking","Pausar monitoramento")
        , ["Reanudar seguimiento"]=("Resume tracking","Retomar monitoramento")
        , ["Al cerrar la ventana"]=("When closing the window","Ao fechar a janela")
        , ["Cambiar contraseña"]=("Change password","Alterar senha")
        , ["Iniciar sesión"]=("Sign in","Entrar"), ["Crear cuenta"]=("Create account","Criar conta")
        , ["Nombre"]=("Name","Nome"), ["Buscar en tu biblioteca…"]=("Search your library…","Pesquisar na biblioteca…")
        , ["Busca en tu biblioteca…"]=("Search your library…","Pesquisar na biblioteca…")
        , ["Los cambios de tema e idioma se guardan en este equipo."]=("Theme and language are saved on this PC.","Tema e idioma são salvos neste PC.")
    };
    private static string Localize(string text) => Translations.TryGetValue(text, out var value) ? ActiveLanguage switch { "English" => value.En, "Português" => value.Pt, _ => text } : text;
}
