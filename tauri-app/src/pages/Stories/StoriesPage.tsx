import { useState } from "react";
import "./StoriesPage.css";

export function StoriesPage() {
  const [activeTab, setActiveTab] = useState<"articulos" | "albumes" | "artistas">("articulos");

  const stories = [
    {
      id: 1,
      title: "La historia detrás de Blonde",
      desc: "Un álbum que cambió la forma de sentir el R&B.",
      image: "https://images.unsplash.com/photo-1534447677768-be436bb09401?w=400&q=80",
    },
    {
      id: 2,
      title: "El renacimiento del indie en los 2010",
      desc: "Cómo una generación volvió a lo íntimo.",
      image: "https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=400&q=80",
    },
    {
      id: 3,
      title: "Cigarettes After Sex: el sonido de la nostalgia",
      desc: "Una estética que convirtió susurros en himnos.",
      image: "https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?w=400&q=80",
    },
    {
      id: 4,
      title: "OK Computer y el mundo digital",
      desc: "Por qué sigue siendo relevante hoy.",
      image: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=400&q=80",
    },
  ];

  return (
    <div className="screen-stories">
      <header className="stories-header">
        <h1 className="stories-title">Historias</h1>
        <p className="stories-subtitle">Detrás de cada canción hay algo que contar.</p>
      </header>

      <div className="stories-toolbar">
        <div className="stories-tabs">
          <button
            className={`stories-tab ${activeTab === "articulos" ? "active" : ""}`}
            onClick={() => setActiveTab("articulos")}
          >
            Artículos
          </button>
          <button
            className={`stories-tab ${activeTab === "albumes" ? "active" : ""}`}
            onClick={() => setActiveTab("albumes")}
          >
            Álbumes
          </button>
          <button
            className={`stories-tab ${activeTab === "artistas" ? "active" : ""}`}
            onClick={() => setActiveTab("artistas")}
          >
            Artistas
          </button>
        </div>
        <div className="stories-view-all">
          <span>Ver todos →</span>
        </div>
      </div>

      <div className="stories-grid">
        {stories.map((story) => (
          <div key={story.id} className="story-card">
            <img src={story.image} alt={story.title} className="story-bg" />
            <div className="story-overlay">
              <div className="story-content">
                <h3 className="story-card-title">{story.title}</h3>
                <p className="story-card-desc">{story.desc}</p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
