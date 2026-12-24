using Microsoft.UI.Xaml.Controls;

namespace Moodm_App;

public sealed partial class MainWindow
{
    private void ArtistProfileShell(string name)
    {
        Page.Children.Add(Link("‹  Artistas", () => { libraryTab = "Artistas"; Navigate("Biblioteca"); }));
        Page.Children.Add(V(10, Txt("ARTISTA", 11, "#9DA7AB"), Txt(name, 40, serif: true)));
        Page.Children.Add(Tabs(["Vista general", "Canciones", "Álbumes"], detailTab, tab => { detailTab = tab; Render(); }));
        if (detailTab is "Vista general" or "Canciones")
            Page.Children.Add(Card(V(16, Txt("Canciones", 24, serif: true), Empty("Todavía no hay canciones.", "Esta sección está preparada para añadirlas."))));
        if (detailTab is "Vista general" or "Álbumes")
            Page.Children.Add(Card(V(16, Txt("Álbumes", 24, serif: true), Empty("Todavía no hay álbumes.", "Esta sección está preparada para añadirlos."))));
    }
}
