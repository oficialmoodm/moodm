import React, { useState } from "react";
import { useMusic } from "../../context/MusicContext";
import { X, Lock, Mail, User, ShieldCheck } from "lucide-react";
import "./AuthModal.css";

export const AuthModal: React.FC = () => {
  const { isAuthOpen, setIsAuthOpen, login } = useMusic();
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState("uriel@moodm.app");
  const [name, setName] = useState("Uriel");
  const [password, setPassword] = useState("••••••••");

  if (!isAuthOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;
    login(email, name || email.split("@")[0]);
  };

  return (
    <div className="auth-overlay" onClick={() => setIsAuthOpen(false)}>
      <div className="auth-card" onClick={(e) => e.stopPropagation()}>
        <button className="auth-close-btn" onClick={() => setIsAuthOpen(false)}>
          <X size={16} />
        </button>

        <div className="auth-header">
          <div className="auth-brand">moodm.</div>
          <h2 className="auth-title font-editorial">
            {isRegister ? "Crea tu cuenta" : "Inicia sesión"}
          </h2>
          <p className="auth-subtitle">
            {isRegister
              ? "Sincroniza tus estadísticas, diario de escucha y lugares en la nube."
              : "Accede a tu historial de escucha en tiempo real y análisis de hábitos."}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="auth-form">
          {isRegister && (
            <div className="auth-field">
              <label className="auth-label">Nombre de usuario</label>
              <div className="auth-input-wrapper">
                <User size={15} className="auth-icon" />
                <input
                  type="text"
                  className="auth-input"
                  placeholder="Tu nombre o alias"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
            </div>
          )}

          <div className="auth-field">
            <label className="auth-label">Correo electrónico</label>
            <div className="auth-input-wrapper">
              <Mail size={15} className="auth-icon" />
              <input
                type="email"
                className="auth-input"
                placeholder="ejemplo@moodm.app"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="auth-field">
            <label className="auth-label">Contraseña</label>
            <div className="auth-input-wrapper">
              <Lock size={15} className="auth-icon" />
              <input
                type="password"
                className="auth-input"
                placeholder="Tu contraseña secreta"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
          </div>

          <button type="submit" className="auth-submit-btn">
            <ShieldCheck size={16} />
            <span>{isRegister ? "Registrar e Iniciar" : "Iniciar Sesión"}</span>
          </button>
        </form>

        <div className="auth-footer">
          <span>{isRegister ? "¿Ya tienes una cuenta?" : "¿No tienes una cuenta aún?"}</span>
          <button
            type="button"
            className="auth-toggle-btn"
            onClick={() => setIsRegister(!isRegister)}
          >
            {isRegister ? "Inicia sesión aquí" : "Crear cuenta nueva"}
          </button>
        </div>
      </div>
    </div>
  );
};
