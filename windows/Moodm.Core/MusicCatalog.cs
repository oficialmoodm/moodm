using System.Globalization;
using System.Net.Http;
using System.Text.Json;
namespace Moodm.Core;
public record CatalogResult(string Kind, string Name, string Artist, string Album, string Url);
public static class MusicCatalog
{
    private static readonly HttpClient Client = new() { Timeout = TimeSpan.FromSeconds(15) };
    public static bool Matches(string value, string query) => CultureInfo.InvariantCulture.CompareInfo.IndexOf(value, query.Trim(), CompareOptions.IgnoreCase | CompareOptions.IgnoreNonSpace) >= 0;
    public static Uri SearchUri(string query, string kind)
    {
        string entity = kind switch { "Artistas" => "musicArtist", "Álbumes" => "album", "Canciones" => "song", _ => throw new ArgumentException("Tipo de búsqueda inválido") };
        return new Uri("https://itunes.apple.com/search?media=music&country=MX&limit=25&entity=" + entity + "&term=" + Uri.EscapeDataString(query.Trim()));
    }
    public static async Task<IReadOnlyList<CatalogResult>> Search(string query, string kind, CancellationToken cancellation)
    {
        if (query.Trim().Length < 2) return [];
        using var stream = await Client.GetStreamAsync(SearchUri(query, kind), cancellation);
        using var json = await JsonDocument.ParseAsync(stream, cancellationToken: cancellation);
        var rows = new List<CatalogResult>();
        foreach(var item in json.RootElement.GetProperty("results").EnumerateArray()) {
            string Get(string key) => item.TryGetProperty(key, out var value) ? value.GetString() ?? "" : "";
            string name = Get(kind == "Artistas" ? "artistName" : kind == "Álbumes" ? "collectionName" : "trackName");
            string url = Get(kind == "Artistas" ? "artistLinkUrl" : kind == "Álbumes" ? "collectionViewUrl" : "trackViewUrl");
            if (name.Length > 0) rows.Add(new(kind, name, Get("artistName"), Get("collectionName"), url));
        }
        return rows.DistinctBy(x => (x.Name, x.Artist, x.Album)).ToArray();
    }
    public static bool IsStoreUrl(string url) => Uri.TryCreate(url, UriKind.Absolute, out var uri) && uri.Scheme == "https" && (uri.Host == "music.apple.com" || uri.Host == "itunes.apple.com");
}
