import { useState } from "react";
import { ChevronDown } from "lucide-react";
import "./SettingsPage.css";

export function SettingsPage() {
  const [activeTab, setActiveTab] = useState<"general" | "seguimiento" | "conexiones" | "privacidad" | "datos" | "cuenta">("general");

  
  
  

  return (
    <div className="screen-settings">
      {/* HEADER */}
      <header className="settings-top-header">
        <h1 className="settings-title">Configuración</h1>
      </header>

      {/* TABS */}
      <div className="settings-tabs-bar">
        <button
          type="button"
          className={`set-tab-pill ${activeTab === "general" ? "active" : ""}`}
          onClick={() => setActiveTab("general")}
        >
          General
        </button>
        <button
          type="button"
          className={`set-tab-pill ${activeTab === "seguimiento" ? "active" : ""}`}
          onClick={() => setActiveTab("seguimiento")}
        >
          Seguimiento
        </button>
        <button
          type="button"
          className={`set-tab-pill ${activeTab === "conexiones" ? "active" : ""}`}
          onClick={() => setActiveTab("conexiones")}
        >
          Conexiones
        </button>
        <button
          type="button"
          className={`set-tab-pill ${activeTab === "privacidad" ? "active" : ""}`}
          onClick={() => setActiveTab("privacidad")}
        >
          Privacidad
        </button>
        <button
          type="button"
          className={`set-tab-pill ${activeTab === "datos" ? "active" : ""}`}
          onClick={() => setActiveTab("datos")}
        >
          Datos
        </button>
        <button
          type="button"
          className={`set-tab-pill ${activeTab === "cuenta" ? "active" : ""}`}
          onClick={() => setActiveTab("cuenta")}
        >
          Cuenta
        </button>
      </div>

      {/* TWO COLUMNS BODY */}
      <div className="settings-two-cols-body">
        {/* LEFT COLUMN: PROFILE & FORM */}
        <div className="settings-profile-col">
          <div className="profile-header-box">
            <div className="profile-img-wrap">
              <img src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&q=80" alt="Alex Rivera" className="profile-avatar" />
            </div>
            <div className="profile-info-text">
              <h2>Alex Rivera</h2>
              <p>alex.rivera@email.com</p>
              <button type="button" className="btn-edit-profile">Editar perfil</button>
            </div>
          </div>

          <div className="profile-form">
            <div className="form-group">
              <label>Correo electrónico</label>
              <input type="email" defaultValue="alex.rivera@email.com" />
            </div>
            
            <div className="form-group">
              <label>País</label>
              <div className="custom-select-box">
                <span>México</span>
                <ChevronDown size={14} />
              </div>
            </div>

            <div className="form-group">
              <label>Idioma</label>
              <div className="custom-select-box">
                <span>Español</span>
                <ChevronDown size={14} />
              </div>
            </div>

            <div className="form-group">
              <label>Zona horaria</label>
              <div className="custom-select-box">
                <span>(GMT-6) Ciudad de México</span>
                <ChevronDown size={14} />
              </div>
            </div>

            <div className="form-group">
              <label>Tema</label>
              <div className="custom-select-box">
                <span>Oscuro</span>
                <ChevronDown size={14} />
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: PLAN & CONNECTIONS */}
        <div className="settings-cards-col">
          <div className="settings-card">
            <h3>Tu plan</h3>
            <h2>moodm. Free</h2>
            <ul className="plan-features">
              <li>✓ Seguimiento local</li>
              <li>✓ Estadísticas personales</li>
              <li>✓ Biblioteca ilimitada</li>
            </ul>
            <button type="button" className="btn-upgrade-plan">Mejorar plan</button>
          </div>

          <div className="settings-card">
            <h3>Conexiones</h3>
            <div className="connection-item">
              <div className="conn-left">
                <img src="/spotify-icon.svg" alt="Spotify" width={20} />
                <span>Spotify</span>
              </div>
              <div className="conn-right">
                <span className="status-badge connected">● Conectado</span>
                <button type="button" className="btn-conn-action">Desconectar</button>
              </div>
            </div>

            <div className="connection-item">
              <div className="conn-left">
                <img src="/google-icon.svg" alt="Google" width={20} />
                <span>Google</span>
              </div>
              <div className="conn-right">
                <span className="status-badge disconnected">○ No conectado</span>
                <button type="button" className="btn-conn-action connect">Conectar</button>
              </div>
            </div>

            <div className="connection-item">
              <div className="conn-left">
                <img src="/microsoft-icon.svg" alt="Microsoft" width={20} />
                <span>Microsoft</span>
              </div>
              <div className="conn-right">
                <span className="status-badge disconnected">○ No conectado</span>
                <button type="button" className="btn-conn-action connect">Conectar</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
