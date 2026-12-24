import React from "react";
import { useMusic } from "../../context/MusicContext";
import { X, Clock, PlayCircle, Disc, Trash2, LogOut } from "lucide-react";
import "./UserProfileModal.css";

export const UserProfileModal: React.FC = () => {
  const {
    isProfileOpen,
    setIsProfileOpen,
    user,
    stats,
    recentSessions,
    logout,
    clearAllData,
    livePlayback,
    formatDuration,
  } = useMusic();

  if (!isProfileOpen) return null;

  return (
    <div className="profile-overlay" onClick={() => setIsProfileOpen(false)}>
      <div className="profile-card" onClick={(e) => e.stopPropagation()}>
        <button className="profile-close-btn" onClick={() => setIsProfileOpen(false)}>
          <X size={16} />
        </button>

        <div className="profile-header">
          <div className="profile-avatar-container">
            <div className="profile-avatar-placeholder">
              {user.name.charAt(0).toUpperCase()}
            </div>
            <div className="profile-online-badge" />
          </div>
          <div className="profile-user-info">
            <div className="profile-name-row">
              <h2 className="profile-name font-editorial">{user.name}</h2>
              <span className="profile-badge">Local-First</span>
            </div>
            <div className="profile-email">{user.email}</div>
            <div className="profile-joined">Sesión activa en este equipo</div>
          </div>
        </div>

        {/* Real-time Listening Stats */}
        <div className="profile-section-title">
          <span>Estadísticas en Tiempo Real</span>
          {livePlayback.is_playing && (
            <div className="live-indicator">
              <span className="live-dot" />
              <span>Escuchando ahora</span>
            </div>
          )}
        </div>

        <div className="profile-stats-grid">
          <div className="profile-stat-box primary">
            <div className="stat-box-icon"><Clock size={16} /></div>
            <div className="stat-box-content">
              <div className="stat-box-value">
                {formatDuration(stats.total_listened_ms)}
              </div>
              <div className="stat-box-label">Tiempo Total Registrado</div>
            </div>
          </div>

          <div className="profile-stat-box">
            <div className="stat-box-icon"><PlayCircle size={16} /></div>
            <div className="stat-box-content">
              <div className="stat-box-value">{stats.sessions_count}</div>
              <div className="stat-box-label">Sesiones Computadas</div>
            </div>
          </div>

          <div className="profile-stat-box">
            <div className="stat-box-icon"><Disc size={16} /></div>
            <div className="stat-box-content">
              <div className="stat-box-value">{stats.artist_count}</div>
              <div className="stat-box-label">Artistas Diferentes</div>
            </div>
          </div>

          <div className="profile-stat-box">
            <div className="stat-box-icon"><Disc size={16} /></div>
            <div className="stat-box-content">
              <div className="stat-box-value">{stats.song_count}</div>
              <div className="stat-box-label">Canciones Únicas</div>
            </div>
          </div>
        </div>

        {/* Recent Session Log */}
        <div className="profile-section-title">
          Últimas Sesiones ({recentSessions.length})
        </div>
        <div className="profile-history-scroll">
          {recentSessions.slice(0, 5).map((item) => (
            <div key={item.id} className="profile-history-row">
              <div className="history-details">
                <div className="history-title">{item.track_title}</div>
                <div className="history-artist">{item.artist_name}</div>
              </div>
              <span className="history-badge">{formatDuration(item.listened_ms)}</span>
            </div>
          ))}
          {recentSessions.length === 0 && (
            <div className="profile-empty-text">Sin sesiones registradas aún.</div>
          )}
        </div>

        {/* Actions */}
        <div className="profile-actions">
          <button
            className="profile-btn-danger"
            onClick={() => {
              if (confirm("¿Estás seguro de que deseas reiniciar todos los datos y el historial?")) {
                clearAllData();
              }
            }}
          >
            <Trash2 size={14} />
            <span>Eliminar datos y reiniciar</span>
          </button>

          <button className="profile-btn-secondary" onClick={logout}>
            <LogOut size={14} />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </div>
    </div>
  );
};
