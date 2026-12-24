import { useState, useEffect } from "react";
import { AppLayout } from "../layouts/AppLayout";
import { NavTabId } from "../components/navigation/Sidebar";
import { HomePage } from "../pages/Home/HomePage";
import { ActivityPage } from "../pages/Activity/ActivityPage";
import { LibraryPage } from "../pages/Library/LibraryPage";
import { StatsPage } from "../pages/Stats/StatsPage";
import { ArtistDetailPage } from "../pages/Explore/ArtistDetailPage";
import { StoriesPage } from "../pages/Stories/StoriesPage";
import { SettingsPage } from "../pages/Settings/SettingsPage";
import { MusicProvider } from "../context/MusicContext";
import { LoginPage } from "../pages/Auth/LoginPage";
import { RegisterPage } from "../pages/Auth/RegisterPage";
import { OnboardingPage } from "../pages/Auth/OnboardingPage";
import { LyricsPage } from "../features/lyrics/LyricsPage";
import "../styles/global.css";

type AppView = "login" | "register" | "onboarding" | "main";

function AppContent() {
  const [currentView, setCurrentView] = useState<AppView>("login");
  const [currentTab, setCurrentTab] = useState<NavTabId>("home");

  // Desktop Global Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (currentView !== "main") return;
      if (e.ctrlKey) {
        if (e.key === "1") {
          e.preventDefault();
          setCurrentTab("home");
        } else if (e.key === "2") {
          e.preventDefault();
          setCurrentTab("activity");
        } else if (e.key === "3") {
          e.preventDefault();
          setCurrentTab("library");
        } else if (e.key === "4") {
          e.preventDefault();
          setCurrentTab("stats");
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [currentView]);

  const renderMainContent = () => {
    switch (currentTab) {
      case "home": return <HomePage />;
      case "activity": return <ActivityPage />;
      case "lyrics": return <LyricsPage />;
      case "library": return <LibraryPage />;
      case "stats": return <StatsPage />;
      case "explore": return <ArtistDetailPage />;
      case "stories": return <StoriesPage />;
      case "settings": return <SettingsPage />;
      default: return <HomePage />;
    }
  };

  if (currentView === "login") {
    return <LoginPage onNavigate={setCurrentView} />;
  }

  if (currentView === "register") {
    return <RegisterPage onNavigate={setCurrentView} />;
  }

  if (currentView === "onboarding") {
    return <OnboardingPage onNavigate={setCurrentView} />;
  }

  return (
    <AppLayout currentTab={currentTab} onSelectTab={setCurrentTab}>
      {renderMainContent()}
    </AppLayout>
  );
}

export function App() {
  return (
    <MusicProvider>
      <AppContent />
    </MusicProvider>
  );
}

export default App;
