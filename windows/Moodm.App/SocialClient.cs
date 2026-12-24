using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;

namespace Moodm_App;

public sealed class SocialClient(AccountClient account)
{
    private readonly HttpClient http = new() { Timeout = TimeSpan.FromSeconds(12) };
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task<JsonElement> Request(string path, HttpMethod? method = null, object? body = null)
    {
        using var request = new HttpRequestMessage(method ?? HttpMethod.Get, account.Endpoint.TrimEnd('/') + "/v1/" + path.TrimStart('/'));
        if (account.Token is not null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", account.Token);
        if (body is not null) request.Content = new StringContent(JsonSerializer.Serialize(body, Json), Encoding.UTF8, "application/json");
        using var response = await http.SendAsync(request);
        var raw = await response.Content.ReadAsStringAsync();
        if (!response.IsSuccessStatusCode)
        {
            string? serverMessage = null;
            if (response.StatusCode is System.Net.HttpStatusCode.BadRequest or System.Net.HttpStatusCode.Conflict)
            {
                try { using var doc = JsonDocument.Parse(raw); if (doc.RootElement.TryGetProperty("message", out var m)) serverMessage = m.GetString(); } catch { }
            }
            throw new InvalidOperationException(serverMessage ?? response.StatusCode switch {
                System.Net.HttpStatusCode.Unauthorized => "Inicia sesión para usar Moodm Social.",
                System.Net.HttpStatusCode.Forbidden => "Este perfil es privado o no está disponible.",
                System.Net.HttpStatusCode.Conflict => "Ese nombre de usuario ya está ocupado por otra cuenta.",
                _ => "No se pudo conectar con Moodm Social."
            });
        }
        return JsonSerializer.Deserialize<JsonElement>(raw);
    }
}
