using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Moodm.Core;
namespace Moodm_App;
public sealed partial class MainWindow
{
    private string musicQuery = "", searchKind = "Canciones", searchSource = "Mi biblioteca";
    private CancellationTokenSource? catalogRequest;
    private void MusicSearch()
    {
        catalogRequest?.Cancel();
        Heading("Buscar música", "Artistas, canciones y álbumes. Cada resultado, en su lugar.");
        var results = V(12);
        var input = new TextBox { PlaceholderText = "Buscar cantantes, canciones o álbumes…", Text = musicQuery, HorizontalAlignment = HorizontalAlignment.Stretch };
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(input, "Buscar música");
        async Task Search() {
            catalogRequest?.Cancel(); catalogRequest = new(); var token = catalogRequest.Token;
            musicQuery = input.Text.Trim(); results.Children.Clear();
            if (musicQuery.Length < 2) { results.Children.Add(Empty("¿Qué quieres encontrar?", "Escribe al menos dos letras.")); return; }
            if (searchSource == "Mi biblioteca") {
                var groups = LibraryAnalytics.Group(AllRows, searchKind).Where(g => MusicCatalog.Matches(g.Name + " " + g.Artist + " " + g.Album, musicQuery)).Take(50).ToArray();
                foreach(var group in groups) {
                    var selectedKind = searchKind;
                    results.Children.Add(Card(Split(V(5, Txt(group.Name, 20, serif:true), Txt(group.Artist, 12, "#A7B6BA")), Btn("Abrir", () => OpenDetail(group, selectedKind))), 18));
                }
                if (groups.Length == 0) results.Children.Add(Empty("Sin coincidencias en tu biblioteca.", "Puedes buscar en el catálogo en línea."));
                return;
            }
            results.Children.Add(Txt("Buscando en el catálogo…", 14, "#A7B6BA"));
            try {
                var found = await MusicCatalog.Search(musicQuery, searchKind, token);
                if (token.IsCancellationRequested || route != "Buscar") return;
                results.Children.Clear();
                foreach (var result in found) {
                    var card = V(6, Txt(result.Name, 20, serif:true), Txt(result.Kind + " · " + result.Artist, 12, "#A7B6BA"));
                    if (!string.IsNullOrEmpty(result.Album) && result.Kind == "Canciones") card.Children.Add(Txt(result.Album, 11, "#8FA2A8"));
                    if (MusicCatalog.IsStoreUrl(result.Url)) card.Children.Add(Link("Ver en Apple Music ↗", () => _ = Windows.System.Launcher.LaunchUriAsync(new Uri(result.Url))));
                    results.Children.Add(Card(card, 18));
                }
                if (found.Count == 0) results.Children.Add(Empty("No encontramos coincidencias.", "Prueba otro nombre o cambia el tipo de resultado."));
            } catch(OperationCanceledException) { if (!token.IsCancellationRequested && route == "Buscar") { results.Children.Clear(); results.Children.Add(Txt("La búsqueda tardó demasiado. Inténtalo de nuevo.", 14)); } }
            catch { if (!token.IsCancellationRequested && route == "Buscar") { results.Children.Clear(); results.Children.Add(Txt("El catálogo no está disponible. Puedes seguir buscando en tu biblioteca.", 14)); } }
        }
        input.KeyDown += (_, e) => { if(e.Key == Windows.System.VirtualKey.Enter) _ = Search(); };
        Page.Children.Add(Split(input, Btn("Buscar", () => _ = Search())));
        Page.Children.Add(Tabs(["Canciones", "Artistas", "Álbumes"], searchKind, kind => { musicQuery = input.Text; searchKind = kind; Render(); }));
        Page.Children.Add(Tabs(["Mi biblioteca", "Catálogo en línea"], searchSource, source => { musicQuery = input.Text; searchSource = source; Render(); }));
        Page.Children.Add(Txt(searchSource == "Mi biblioteca" ? "Búsqueda local · no necesita conexión" : "Catálogo de iTunes / Apple · solo se envía el texto que buscas al pulsar Buscar.", 11, "#8FA2A8"));
        Page.Children.Add(results);
        if (searchSource == "Mi biblioteca") _ = Search();
    }
}
