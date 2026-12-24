using System;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;
using Windows.Security.Credentials;

namespace Moodm_App;

public sealed class AccountClient
{
    public string Endpoint { get; }
    public string? Token { get; private set; }
    public string? Name { get; private set; }
    public string? Email { get; private set; }
    public bool SignedIn => Token is not null;
    private readonly HttpClient client = new() { Timeout = TimeSpan.FromSeconds(20) };
    private const string VaultResource = "Moodm.Account.Session.v1";

    public AccountClient()
    {
        Endpoint = Environment.GetEnvironmentVariable("MOODM_AUTH_URL") ?? "https://auth.moodm.app";
        var uri = new Uri(Endpoint);
        if (uri.Scheme != "https" && !uri.IsLoopback) throw new InvalidOperationException("El servicio de cuentas requiere HTTPS.");
    }

    public async Task<JsonElement> Request(string path, object? body = null, bool isRawPath = false)
    {
        var targetUrl = isRawPath
            ? Endpoint.TrimEnd('/') + "/" + path.TrimStart('/')
            : Endpoint.TrimEnd('/') + "/api/auth/" + path.TrimStart('/');

        using var req = new HttpRequestMessage(body is null ? HttpMethod.Get : HttpMethod.Post, targetUrl);
        req.Headers.TryAddWithoutValidation("Origin", Endpoint);
        if (Token is not null) req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", Token);
        if (body is not null) req.Content = new StringContent(JsonSerializer.Serialize(body), Encoding.UTF8, "application/json");
        using var response = await client.SendAsync(req);
        var text = await response.Content.ReadAsStringAsync();
        JsonElement data;
        try { data = JsonSerializer.Deserialize<JsonElement>(text); }
        catch { throw new InvalidOperationException("El servicio de cuentas no respondió correctamente."); }

        if (!response.IsSuccessStatusCode)
        {
            if (data.ValueKind == JsonValueKind.Object && data.TryGetProperty("message", out var msg) && msg.GetString() is { Length: > 0 } customMsg)
            {
                throw new InvalidOperationException(customMsg);
            }
            throw new InvalidOperationException(
                response.StatusCode == System.Net.HttpStatusCode.Unauthorized
                    ? "El correo o la contraseña no son correctos, o la sesión venció."
                    : response.StatusCode == System.Net.HttpStatusCode.TooManyRequests
                        ? "Demasiados intentos. Espera un minuto y vuelve a intentar."
                        : "No se pudo completar la solicitud. Revisa los datos e inténtalo nuevamente.");
        }

        if (response.Headers.TryGetValues("set-auth-token", out var tokens))
        {
            Token = tokens.First();
        }
        else if (data.ValueKind == JsonValueKind.Object && data.TryGetProperty("token", out var tok) && tok.GetString() is { Length: > 0 } tokStr)
        {
            Token = tokStr;
        }

        return data;
    }

    public async Task SignIn(string email, string password, string? name, bool remember)
    {
        var data = await Request(
            name is null ? "sign-in/email" : "sign-up/email",
            name is null ? new { email = email.Trim().ToLowerInvariant(), password } : (object)new { email = email.Trim().ToLowerInvariant(), password, name = name.Trim() });

        if (Token is null && data.ValueKind == JsonValueKind.Object && data.TryGetProperty("token", out var tok))
        {
            Token = tok.GetString();
        }

        if (Token is null) throw new InvalidOperationException("No se recibió una sesión válida.");
        await ReadSession();
        if (remember) Save(); else Forget();
    }

    public async Task<string?> RequestResetAsync(string email)
    {
        var data = await Request("v1/auth/request-reset", new { email = email.Trim().ToLowerInvariant() }, true);
        if (data.ValueKind == JsonValueKind.Object && data.TryGetProperty("resetCode", out var code))
        {
            return code.GetString();
        }
        return null;
    }

    public async Task ResetPasswordWithCodeAsync(string email, string resetCode, string newPassword)
    {
        await Request("v1/auth/reset-password", new
        {
            email = email.Trim().ToLowerInvariant(),
            resetCode = resetCode.Trim().ToUpperInvariant(),
            newPassword
        }, true);
    }

    public async Task RecoverWithKeyAsync(string email, string recoveryKey, string newPassword)
    {
        await Request("v1/auth/recover-with-key", new
        {
            email = email.Trim().ToLowerInvariant(),
            recoveryKey = recoveryKey.Trim().ToUpperInvariant(),
            newPassword
        }, true);
    }

    public async Task<string> GetRecoveryKeyAsync()
    {
        var data = await Request("v1/auth/recovery-key", null, true);
        if (data.ValueKind == JsonValueKind.Object && data.TryGetProperty("recoveryKey", out var key))
        {
            return key.GetString() ?? "";
        }
        throw new InvalidOperationException("No se pudo obtener la clave de emergencia.");
    }

    public async Task<string> RegenerateRecoveryKeyAsync()
    {
        var data = await Request("v1/auth/recovery-key/regenerate", new { }, true);
        if (data.ValueKind == JsonValueKind.Object && data.TryGetProperty("recoveryKey", out var key))
        {
            return key.GetString() ?? "";
        }
        throw new InvalidOperationException("No se pudo regenerar la clave de emergencia.");
    }

    public async Task<bool> Restore()
    {
        try
        {
            var credential = new PasswordVault().Retrieve(VaultResource, Endpoint);
            credential.RetrievePassword();
            Token = credential.Password;
            await ReadSession();
            return true;
        }
        catch
        {
            Token = null;
            return false;
        }
    }

    private async Task ReadSession()
    {
        var data = await Request("get-session");
        if (data.ValueKind != JsonValueKind.Object || !data.TryGetProperty("user", out var user))
        {
            Token = null;
            throw new InvalidOperationException("Tu sesión venció. Vuelve a iniciar sesión.");
        }
        Name = user.GetProperty("name").GetString();
        Email = user.GetProperty("email").GetString();
    }

    public async Task ChangePassword(string current, string password)
    {
        await Request("change-password", new { currentPassword = current, newPassword = password, revokeOtherSessions = true });
        // A rotated token must replace a remembered session; do not create persistence implicitly.
        try { new PasswordVault().Retrieve(VaultResource, Endpoint); Save(); } catch { }
    }

    public async Task SignOut()
    {
        try { if (Token is not null) await Request("sign-out", new { }); }
        finally { Forget(); Token = Name = Email = null; }
    }

    private void Save() { Forget(); new PasswordVault().Add(new PasswordCredential(VaultResource, Endpoint, Token!)); }
    private void Forget() { try { var vault = new PasswordVault(); vault.Remove(vault.Retrieve(VaultResource, Endpoint)); } catch { } }
}
