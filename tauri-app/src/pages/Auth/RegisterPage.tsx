import "./Auth.css";

interface RegisterPageProps {
  onNavigate: (route: "login" | "register" | "onboarding" | "main") => void;
}

export function RegisterPage({ onNavigate }: RegisterPageProps) {
  return (
    <div className="auth-layout">
      <div className="auth-top-nav">
        <button className="btn-back" onClick={() => onNavigate("login")}>
          &lt;
        </button>
      </div>

      <div className="auth-container">
        <div className="auth-header">
          <h1>moodm.</h1>
          <h2>Crea tu cuenta</h2>
          <p>Comienza a construir tu historia musical.</p>
        </div>

        <form className="auth-form" onSubmit={(e) => { e.preventDefault(); onNavigate("onboarding"); }}>
          <input type="text" placeholder="Nombre" required />
          <input type="email" placeholder="Correo electrónico" required />
          <input type="password" placeholder="Contraseña" required />
          
          <div className="auth-checkboxes">
            <label>
              <input type="checkbox" required />
              <span>Acepto los Términos y condiciones</span>
            </label>
            <label>
              <input type="checkbox" />
              <span>Quiero recibir novedades de moodm.</span>
            </label>
          </div>

          <button className="btn-primary" type="submit">
            Crear cuenta
          </button>
        </form>

        <div className="auth-divider">
          <span>o continuar con</span>
        </div>

        <div className="auth-social-icons">
          <button className="btn-icon" onClick={() => onNavigate("onboarding")}><img src="/spotify-icon.svg" alt="Spotify" /></button>
          <button className="btn-icon" onClick={() => onNavigate("onboarding")}><img src="/google-icon.svg" alt="Google" /></button>
          <button className="btn-icon" onClick={() => onNavigate("onboarding")}><img src="/microsoft-icon.svg" alt="Microsoft" /></button>
        </div>

        <div className="auth-switch">
          <span>¿Ya tienes cuenta? </span>
          <button onClick={() => onNavigate("login")}>Iniciar sesión</button>
        </div>
      </div>
    </div>
  );
}
