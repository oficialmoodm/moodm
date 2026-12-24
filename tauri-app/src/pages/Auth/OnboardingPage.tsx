import "./Auth.css";

interface OnboardingPageProps {
  onNavigate: (route: "login" | "register" | "onboarding" | "main") => void;
}

export function OnboardingPage({ onNavigate }: OnboardingPageProps) {
  return (
    <div className="auth-layout onboarding-layout">
      <div className="auth-container">
        <div className="onboarding-image">
          {/* Placeholder for the vinyl/book image */}
          <div className="vinyl-placeholder"></div>
        </div>

        <div className="auth-header onboarding-header">
          <h2>Bienvenido a moodm.</h2>
          <p>Tu música también cuenta una historia.</p>
        </div>

        <div className="onboarding-features">
          <div className="feature-item">
            <div className="feature-icon">⏱️</div>
            <div className="feature-text">
              <h4>Seguimiento automático</h4>
              <p>Detecta tu música en segundo plano.</p>
            </div>
          </div>
          <div className="feature-item">
            <div className="feature-icon">📊</div>
            <div className="feature-text">
              <h4>Estadísticas reales</h4>
              <p>Basadas en lo que escuchas, no en suposiciones.</p>
            </div>
          </div>
          <div className="feature-item">
            <div className="feature-icon">🎵</div>
            <div className="feature-text">
              <h4>Tu biblioteca</h4>
              <p>Organiza artistas, álbumes y canciones.</p>
            </div>
          </div>
          <div className="feature-item">
            <div className="feature-icon">🔒</div>
            <div className="feature-text">
              <h4>Privacidad primero</h4>
              <p>Tus datos, bajo tu control.</p>
            </div>
          </div>
        </div>

        <button className="btn-primary btn-comenzar" onClick={() => onNavigate("main")}>
          Comenzar
        </button>
      </div>
    </div>
  );
}
