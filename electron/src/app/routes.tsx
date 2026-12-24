import { Music } from '@/features/moodm/Music';
import { AuditsPage } from '@/features/moodm/AuditsPage';
import { Replay } from '@/features/moodm/Replay';
import { Collections } from '@/features/moodm/Collections';
import { ConnectionsPage } from '@/features/moodm/ConnectionsPage';
import { ArtistHistory } from '@/features/moodm/ArtistHistory';
import { Social } from '@/features/moodm/Social';
import { PersonProfile } from '@/features/moodm/PersonProfile';
import { PulsePage } from '@/features/pulse/PulsePage';
import { Routes, Route, Navigate } from "react-router-dom";
import LoginPage from "@/features/auth/ui/LoginPage";
import {
  Home,
  Lyrics,
  History,
  Statistics,
  Settings,
  Profile,
  Library,
  Stories,
} from "@/features/moodm/pages";

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/music" element={<Music />} />
      <Route path="/audits" element={<AuditsPage />} />
      <Route path="/replay" element={<Replay />} />
      <Route path="/playlists" element={<Collections />} />
      <Route path="/connections" element={<ConnectionsPage />} />
      <Route path="/lyrics" element={<Lyrics />} />
      <Route path="/player" element={<Lyrics />} />
      <Route path="/activity" element={<History />} />
      <Route path="/library" element={<Library />} />
      <Route path="/statistics" element={<Statistics />} />
      <Route path="/undertone/*" element={<Navigate to="/" replace />} />
      <Route path="/pulse" element={<PulsePage />} />
      <Route path="/settings" element={<Settings />} />
      <Route path="/profile" element={<Profile />} />
      <Route path="/artists" element={<ArtistHistory />} />
      <Route path="/artist/:name" element={<ArtistHistory />} />
      <Route path="/u/:username" element={<PersonProfile />} />
      <Route path="/person/:username" element={<PersonProfile />} />
      <Route path="/person" element={<PersonProfile />} />
      <Route path="/explore" element={<Library explore />} />
      <Route path="/stories" element={<Stories />} />
      <Route path="/social" element={<Social />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
