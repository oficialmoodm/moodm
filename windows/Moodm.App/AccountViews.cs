using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Imaging;
using Microsoft.UI.Xaml.Shapes;
using System;
using System.IO;
using System.Net.Mail;
using System.Threading.Tasks;

namespace Moodm_App;

public sealed partial class MainWindow
{
    private readonly AccountClient account = new();
    private Grid? authOverlay;
    private string authMode = "welcome";
    private bool authBusy;

    private UIElement Vinyl(double size)
    {
        var grid = new Grid { Width = size, Height = size };
        for (var i = 0; i < 18; i++) grid.Children.Add(new Ellipse { Width = size - i * size / 27, Height = size - i * size / 27, Fill = i == 0 ? Brush("#050707") : null, Stroke = Brush(i % 3 == 0 ? "#252B2D" : "#111719"), StrokeThickness = 1 });
        grid.Children.Add(new Ellipse { Width = size * .18, Height = size * .18, Fill = Brush("#B3BCBD") });
        grid.Children.Add(new Ellipse { Width = size * .025, Height = size * .025, Fill = Brush("#080B0D") });
        return grid;
    }

    private void ShowAuth(string mode = "welcome")
    {
        if (authBusy) return;
        authMode = mode;
        if (authOverlay is not null) Root.Children.Remove(authOverlay);
        foreach (var child in Root.Children) child.Visibility = Visibility.Collapsed;

        authOverlay = new Grid { Background = Brush("#080C0D") };
        Grid.SetColumnSpan(authOverlay, 2);
        Root.Children.Add(authOverlay);

        authOverlay.RowDefinitions.Add(new RowDefinition { Height = new GridLength(36) });
        authOverlay.RowDefinitions.Add(new RowDefinition());

        var drag = new Grid { Background = Brush("#080C0D") };
        authOverlay.Children.Add(drag);
        SetTitleBar(drag);

        var shell = new Grid { MaxWidth = 960, Margin = new Thickness(30), HorizontalAlignment = HorizontalAlignment.Stretch, VerticalAlignment = VerticalAlignment.Center, ColumnSpacing = 76 };
        shell.ColumnDefinitions.Add(new ColumnDefinition());
        shell.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(360) });
        Grid.SetRow(shell, 1);
        authOverlay.Children.Add(new ScrollViewer { Content = shell, VerticalScrollBarVisibility = ScrollBarVisibility.Auto });
        Grid.SetRow((FrameworkElement)authOverlay.Children[1], 1);

        var art = V(22, Vinyl(320), Txt("Más que música,\nuna historia tuya.", 37, serif: true), Txt("La música también dice dónde has estado.", 13, "#8D989E"));
        shell.Children.Add(art);

        var panel = V(15);
        Grid.SetColumn(panel, 1);
        shell.Children.Add(panel);

        var iconPath = System.IO.Path.Combine(AppContext.BaseDirectory, "Assets", "moodm-icon.png");
        if (File.Exists(iconPath)) panel.Children.Add(new Image { Source = new BitmapImage(new Uri(iconPath)), Width = 60, Height = 60, HorizontalAlignment = HorizontalAlignment.Center });

        var brand = Txt("moodm.", 32);
        brand.FontWeight = Microsoft.UI.Text.FontWeights.SemiBold;
        brand.HorizontalAlignment = HorizontalAlignment.Center;
        panel.Children.Add(brand);

        var title = mode switch
        {
            "login" => "Bienvenido de nuevo.",
            "register" => "Crea tu cuenta.",
            "password" => "Cambia tu contraseña.",
            "onboarding" => "Bienvenido a moodm.",
            "recover" => "Recupera tu cuenta.",
            "reset_code" => "Restablecer con código.",
            "recover_key" => "Clave de emergencia.",
            _ => "Tu música, con contexto."
        };
        var heading = Txt(title, mode == "welcome" ? 15 : 24, serif: mode != "welcome");
        heading.HorizontalAlignment = HorizontalAlignment.Center;
        panel.Children.Add(heading);

        var message = Txt("", 12, "#D8AE92");

        if (mode == "onboarding")
        {
            panel.Children.Add(V(18,
                Txt("Comienza a construir tu historia musical.", 13, "#9DA7AB"),
                Txt("◉  Seguimiento automático", 15),
                Txt("Detecta las sesiones compartidas por tus reproductores.", 12, "#9DA7AB"),
                Txt("▥  Estadísticas reales", 15),
                Txt("Basadas en lo que escuchas, no en suposiciones.", 12, "#9DA7AB"),
                Txt("♡  Tu biblioteca", 15),
                Txt("Artistas, álbumes, canciones y favoritas personales.", 12, "#9DA7AB"),
                Txt("⌁  Privacidad primero", 15),
                Txt("Tu historial musical permanece en este equipo.", 12, "#9DA7AB")));
            panel.Children.Add(AuthPrimary("Comenzar", HideAuth));
            return;
        }

        var isRecovery = mode is "recover" or "reset_code" or "recover_key";

        if (mode == "welcome")
        {
            panel.Children.Add(AuthPrimary("Iniciar sesión", () => ShowAuth("login")));
            panel.Children.Add(AuthButton("Crear cuenta", () => ShowAuth("register")));
        }
        else if (mode == "recover")
        {
            panel.Children.Add(Txt("Introduce tu correo para solicitar un código de recuperación.", 12, "#9DA7AB"));
            var email = new TextBox { PlaceholderText = "Correo electrónico", InputScope = new Microsoft.UI.Xaml.Input.InputScope { Names = { new Microsoft.UI.Xaml.Input.InputScopeName { NameValue = Microsoft.UI.Xaml.Input.InputScopeNameValue.EmailSmtpAddress } } } };
            panel.Children.Add(email);

            Button? submit = null;
            submit = AuthPrimary("Solicitar código", async () =>
            {
                if (authBusy) return;
                if (!MailAddress.TryCreate(email.Text.Trim(), out _)) { message.Text = "Introduce un correo válido."; return; }
                authBusy = true; submit!.IsEnabled = false; message.Text = "Solicitando…";
                try
                {
                    var code = await account.RequestResetAsync(email.Text.Trim());
                    authBusy = false;
                    ShowAuth("reset_code");
                    if (!string.IsNullOrEmpty(code)) message.Text = "Código generado: " + code;
                }
                catch (Exception ex) { message.Text = ex.Message; }
                finally { authBusy = false; submit.IsEnabled = true; }
            });
            panel.Children.Add(submit);
            panel.Children.Add(message);
            panel.Children.Add(Link("¿Ya tienes un código? Ingrésalo aquí →", () => ShowAuth("reset_code")));
            panel.Children.Add(Link("Usar clave de recuperación de emergencia →", () => ShowAuth("recover_key")));
            panel.Children.Add(Link("Volver a iniciar sesión", () => ShowAuth("login")));
        }
        else if (mode == "reset_code")
        {
            var email = new TextBox { PlaceholderText = "Correo electrónico" };
            var code = new TextBox { PlaceholderText = "Código de recuperación (6 caracteres)" };
            var password = new PasswordBox { PlaceholderText = "Nueva contraseña · mínimo 6 caracteres", PasswordRevealMode = PasswordRevealMode.Peek, MaxLength = 128 };
            var repeat = new PasswordBox { PlaceholderText = "Confirmar nueva contraseña", PasswordRevealMode = PasswordRevealMode.Peek, MaxLength = 128 };
            panel.Children.Add(email);
            panel.Children.Add(code);
            panel.Children.Add(password);
            panel.Children.Add(repeat);

            Button? submit = null;
            submit = AuthPrimary("Restablecer contraseña", async () =>
            {
                if (authBusy) return;
                if (!MailAddress.TryCreate(email.Text.Trim(), out _)) { message.Text = "Introduce un correo válido."; return; }
                if (string.IsNullOrWhiteSpace(code.Text)) { message.Text = "Introduce el código de recuperación."; return; }
                if (password.Password.Length < 6) { message.Text = "Usa una contraseña de al menos 6 caracteres."; return; }
                if (password.Password != repeat.Password) { message.Text = "Las contraseñas no coinciden."; return; }
                authBusy = true; submit!.IsEnabled = false; message.Text = "Restableciendo…";
                try
                {
                    await account.ResetPasswordWithCodeAsync(email.Text.Trim(), code.Text.Trim(), password.Password);
                    authBusy = false;
                    ShowAuth("login");
                    ShowNotice("Contraseña restablecida correctamente. Ya puedes iniciar sesión.");
                }
                catch (Exception ex) { message.Text = ex.Message; }
                finally { password.Password = repeat.Password = ""; authBusy = false; submit.IsEnabled = true; }
            });
            panel.Children.Add(submit);
            panel.Children.Add(message);
            panel.Children.Add(Link("Solicitar un nuevo código →", () => ShowAuth("recover")));
            panel.Children.Add(Link("Volver a iniciar sesión", () => ShowAuth("login")));
        }
        else if (mode == "recover_key")
        {
            panel.Children.Add(Txt("Restablece el acceso con tu clave de emergencia (formato MOODM-XXXX-XXXX-XXXX).", 12, "#9DA7AB"));
            var email = new TextBox { PlaceholderText = "Correo electrónico" };
            var key = new TextBox { PlaceholderText = "Clave de emergencia" };
            var password = new PasswordBox { PlaceholderText = "Nueva contraseña · mínimo 6 caracteres", PasswordRevealMode = PasswordRevealMode.Peek, MaxLength = 128 };
            var repeat = new PasswordBox { PlaceholderText = "Confirmar nueva contraseña", PasswordRevealMode = PasswordRevealMode.Peek, MaxLength = 128 };
            panel.Children.Add(email);
            panel.Children.Add(key);
            panel.Children.Add(password);
            panel.Children.Add(repeat);

            Button? submit = null;
            submit = AuthPrimary("Restablecer con clave de emergencia", async () =>
            {
                if (authBusy) return;
                if (!MailAddress.TryCreate(email.Text.Trim(), out _)) { message.Text = "Introduce un correo válido."; return; }
                if (string.IsNullOrWhiteSpace(key.Text)) { message.Text = "Introduce la clave de emergencia."; return; }
                if (password.Password.Length < 6) { message.Text = "Usa una contraseña de al menos 6 caracteres."; return; }
                if (password.Password != repeat.Password) { message.Text = "Las contraseñas no coinciden."; return; }
                authBusy = true; submit!.IsEnabled = false; message.Text = "Verificando clave…";
                try
                {
                    await account.RecoverWithKeyAsync(email.Text.Trim(), key.Text.Trim(), password.Password);
                    authBusy = false;
                    ShowAuth("login");
                    ShowNotice("Contraseña restablecida exitosamente. Inicia sesión con tu nueva contraseña.");
                }
                catch (Exception ex) { message.Text = ex.Message; }
                finally { password.Password = repeat.Password = ""; authBusy = false; submit.IsEnabled = true; }
            });
            panel.Children.Add(submit);
            panel.Children.Add(message);
            panel.Children.Add(Link("Recuperar con código por correo →", () => ShowAuth("recover")));
            panel.Children.Add(Link("Volver a iniciar sesión", () => ShowAuth("login")));
        }
        else
        {
            var name = new TextBox { PlaceholderText = "Nombre", MaxLength = 80 };
            var email = new TextBox { PlaceholderText = "Correo electrónico", InputScope = new Microsoft.UI.Xaml.Input.InputScope { Names = { new Microsoft.UI.Xaml.Input.InputScopeName { NameValue = Microsoft.UI.Xaml.Input.InputScopeNameValue.EmailSmtpAddress } } } };
            var current = new PasswordBox { PlaceholderText = "Contraseña actual", PasswordRevealMode = PasswordRevealMode.Peek };
            var password = new PasswordBox { PlaceholderText = mode == "password" ? "Nueva contraseña · mínimo 6 caracteres" : "Contraseña", PasswordRevealMode = PasswordRevealMode.Peek, MaxLength = 128 };
            var repeat = new PasswordBox { PlaceholderText = "Confirmar contraseña", PasswordRevealMode = PasswordRevealMode.Peek, MaxLength = 128 };
            var remember = new CheckBox { Content = "Recordar mi sesión en este equipo", FontSize = 12 };
            var consent = new CheckBox { Content = "He leído la información de privacidad", FontSize = 12 };

            if (mode == "register") panel.Children.Add(name);
            if (mode == "password") panel.Children.Add(current); else panel.Children.Add(email);
            panel.Children.Add(password);
            if (mode is "register" or "password") panel.Children.Add(repeat);
            if (mode == "register") panel.Children.Add(consent);
            if (mode == "login") panel.Children.Add(remember);

            Button? submit = null;
            submit = AuthPrimary(mode == "register" ? "Crear cuenta" : mode == "password" ? "Guardar contraseña" : "Iniciar sesión", async () =>
            {
                if (authBusy) return;
                if (mode != "password" && !MailAddress.TryCreate(email.Text.Trim(), out _)) { message.Text = "Introduce un correo válido."; return; }
                if (mode == "login")
                {
                    if (string.IsNullOrEmpty(password.Password)) { message.Text = "Introduce tu contraseña."; return; }
                }
                else
                {
                    if (password.Password.Length < 6) { message.Text = "Usa una contraseña de al menos 6 caracteres."; return; }
                }
                if (mode is "register" or "password" && password.Password != repeat.Password) { message.Text = "Las contraseñas no coinciden."; return; }
                if (mode == "register" && (string.IsNullOrWhiteSpace(name.Text) || consent.IsChecked != true)) { message.Text = "Escribe tu nombre y revisa la información de privacidad."; return; }

                authBusy = true; submit!.IsEnabled = false; message.Text = "Conectando…";
                try
                {
                    if (mode == "password")
                    {
                        await account.ChangePassword(current.Password, password.Password);
                        authBusy = false;
                        HideAuth();
                        ShowNotice("Contraseña actualizada. Las otras sesiones se han cerrado.");
                    }
                    else
                    {
                        await account.SignIn(email.Text.Trim(), password.Password, mode == "register" ? name.Text.Trim() : null, remember.IsChecked == true);
                        localName = account.Name ?? localName;
                        ProfileName.Text = localName;
                        authBusy = false;
                        if (mode == "register") ShowAuth("onboarding"); else HideAuth();
                    }
                }
                catch (Exception ex)
                {
                    message.Text = ex is System.Net.Http.HttpRequestException or TaskCanceledException
                        ? "No se pudo conectar con el servicio de cuentas. Puedes continuar en modo local."
                        : ex.Message;
                }
                finally { password.Password = current.Password = repeat.Password = ""; authBusy = false; submit.IsEnabled = true; }
            });
            panel.Children.Add(submit);
            panel.Children.Add(message);
            if (mode == "login") panel.Children.Add(Link("¿Olvidaste tu contraseña?", () => ShowAuth("recover")));
        }

        if (mode != "password" && !isRecovery)
        {
            var separator = Txt("o continuar con", 11, "#86949B");
            separator.HorizontalAlignment = HorizontalAlignment.Center;
            panel.Children.Add(separator);

            foreach (var provider in new[] { "Spotify", "Google", "Microsoft" })
            {
                var p = provider;
                var button = AuthButton((p == "Spotify" ? "●   " : p == "Google" ? "G   " : "⊞   ") + "Continuar con " + p, () => message.Text = p + " está pendiente de configurar. Todavía no se ha registrado su aplicación OAuth.");
                panel.Children.Add(button);
            }
            if (mode == "welcome") panel.Children.Add(message);
            panel.Children.Add(Link("Continuar sin cuenta →", HideAuth));
        }

        panel.Children.Add(Link(mode == "welcome" ? "Privacidad" : "← Volver", () =>
        {
            if (mode == "welcome") { HideAuth(); settingsTab = "Privacidad"; Navigate("Configuración"); }
            else if (mode == "password") HideAuth();
            else if (isRecovery) ShowAuth("login");
            else ShowAuth("welcome");
        }));
        panel.Children.Add(Txt(account.Endpoint.StartsWith("http:") ? "Cuentas · entorno local de desarrollo" : "Cuenta Moodm · conexión cifrada", 10, "#71868F"));
    }

    private Button AuthButton(string text, Action action) { var b = Btn(text, action); b.HorizontalAlignment = HorizontalAlignment.Stretch; b.HorizontalContentAlignment = HorizontalAlignment.Center; b.Height = 42; return b; }
    private Button AuthPrimary(string text, Action action) { var b = AuthButton(text, action); b.Background = Brush("#E4E7E8"); b.Foreground = Brush("#101719"); b.FontWeight = Microsoft.UI.Text.FontWeights.SemiBold; return b; }
    private void HideAuth() { if (authBusy) return; if (authOverlay is not null) Root.Children.Remove(authOverlay); authOverlay = null; foreach (var child in Root.Children) child.Visibility = Visibility.Visible; SetTitleBar(DragRegion); Render(); }

    private void AccountSettings()
    {
        Page.Children.Add(Card(V(16,
            Txt(account.SignedIn ? "Tu cuenta Moodm" : "Conecta tu historia", 26, serif: true),
            Txt(account.SignedIn ? account.Email ?? "" : "El seguimiento local funciona sin iniciar sesión.", 13, "#A1ABB0"),
            account.SignedIn ? AuthButton("Cambiar contraseña", () => ShowAuth("password")) : AuthPrimary("Iniciar sesión", () => ShowAuth("login")),
            account.SignedIn ? AuthButton("Ver clave de recuperación de emergencia", async () =>
            {
                try
                {
                    var key = await account.GetRecoveryKeyAsync();
                    ShowNotice("Clave de emergencia:\n" + key + "\n\nGuárdala en un lugar seguro para recuperar tu cuenta.");
                }
                catch (Exception ex)
                {
                    ShowNotice(ex.Message);
                }
            }) : AuthButton("Crear cuenta", () => ShowAuth("register")),
            account.SignedIn ? AuthButton("Cerrar sesión", async () =>
            {
                try { await account.SignOut(); Render(); ShowAuth(); }
                catch { ShowNotice("Sesión local cerrada. No se pudo confirmar el cierre en el servidor."); }
            }) : AuthButton("Crear cuenta", () => ShowAuth("register")),
            Txt("La cuenta no sube automáticamente tu historial. Tus escuchas permanecen en este equipo.", 12, "#889AA4"))));

        Page.Children.Add(Card(V(14,
            Txt("Métodos de inicio de sesión", 22, serif: true),
            Txt("Correo y contraseña", 14),
            Txt("Spotify · Google · Microsoft", 14),
            Txt("Recuperación disponible por código de correo o clave de emergencia. Integraciones OAuth pendientes de registrar.", 12, "#889AA4"))));
    }
}
