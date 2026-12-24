import "./Auth.css";

interface LoginPageProps {
  onNavigate: (route: "login" | "register" | "onboarding" | "main") => void;
}

export function LoginPage({ onNavigate }: LoginPageProps) {
  return (
    <div className="auth-layout">
      <div className="auth-container">
        <div className="auth-header">
          <h1>moodm.</h1>
          <p>Tu música, con contexto.</p>
        </div>

        <div className="auth-actions">
          <button className="btn-primary" onClick={() => onNavigate("main")}>
            Iniciar sesión
          </button>
          <button className="btn-secondary" onClick={() => onNavigate("register")}>
            Crear cuenta
          </button>
        </div>

        <div className="auth-divider">
          <span>o continuar con</span>
        </div>

        <div className="auth-social">
          <button className="btn-social" onClick={() => onNavigate("main")}>
            <img src="/spotify-icon.svg" alt="Spotify" width={20} />
            Continuar con Spotify
          </button>
          <button className="btn-social" onClick={() => onNavigate("main")}>
            <img src="/google-icon.svg" alt="Google" width={20} />
            Continuar con Google
          </button>
          <button className="btn-social" onClick={() => onNavigate("main")}>
            <img src="/microsoft-icon.svg" alt="Microsoft" width={20} />
            Continuar con Microsoft
          </button>
        </div>
      </div>

      <div className="auth-footer">
        <a href="#">Términos</a>
        <a href="#">Privacidad</a>
        <a href="#">Ayuda</a>
      </div>
    </div>
  );
}
