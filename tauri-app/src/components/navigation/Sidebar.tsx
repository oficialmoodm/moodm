import {
  Home,
  Music2,
  MicVocal,
  Library,
  BarChart2,
  Compass,
  BookOpen,
  Search,
  Settings,
} from "lucide-react";
import "./Sidebar.css";

export type NavTabId =
  | "home"
  | "activity"
  | "lyrics"
  | "library"
  | "stats"
  | "explore"
  | "stories"
  | "settings";

interface SidebarProps {
  currentTab: NavTabId;
  onSelectTab: (tab: NavTabId) => void;
}

export function Sidebar({ currentTab, onSelectTab }: SidebarProps) {
  const mainNav: Array<{ id: NavTabId; label: string; icon: typeof Home }> = [
    { id: "home", label: "Inicio", icon: Home },
    { id: "activity", label: "Actividad", icon: Music2 },
    { id: "lyrics", label: "Letra", icon: MicVocal },
    { id: "library", label: "Biblioteca", icon: Library },
    { id: "stats", label: "Estadísticas", icon: BarChart2 },
    { id: "explore", label: "Explorar", icon: Compass },
    { id: "stories", label: "Historias", icon: BookOpen },
  ];

  return (
    <aside className="official-sidebar">
      {/* BRAND & TOP NAV */}
      <div className="sidebar-top-section">
        <div className="sidebar-brand">
          <span className="brand-text">moodm.</span>
        </div>

        <nav className="sidebar-nav-menu">
          {mainNav.map((item) => {
            const Icon = item.icon;
            const isActive = currentTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`sidebar-menu-btn ${isActive ? "active" : ""}`}
                onClick={() => onSelectTab(item.id)}
              >
                <Icon size={16} strokeWidth={1.8} className="menu-icon" />
                <span className="menu-text">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* LOWER & BOTTOM FOOTER */}
      <div className="sidebar-bottom-section">
        <button
          type="button"
          className="sidebar-menu-btn"
          onClick={() => {}}
        >
          <Search size={16} strokeWidth={1.8} className="menu-icon" />
          <span className="menu-text">Buscar</span>
        </button>

        <button
          type="button"
          className={`sidebar-menu-btn settings-btn ${currentTab === "settings" ? "active" : ""}`}
          onClick={() => onSelectTab("settings")}
        >
          <Settings size={16} strokeWidth={1.8} className="menu-icon" />
          <span className="menu-text">Configuración</span>
        </button>
      </div>
    </aside>
  );
}
