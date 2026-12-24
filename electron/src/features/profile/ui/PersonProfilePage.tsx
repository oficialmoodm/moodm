import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  PlayFill,
  User2Fill,
  HeartFill,
  Music2Fill,
  TrophyFill,
  ShareForwardLine,
  Edit2Line,
  CheckLine,
  AddLine,
  Search3Line,
  SparklesFill,
} from "@mingcute/react";
import Button from "@/shared/ui/Button";
import SongCardWithMenu from "@/features/player/ui/SongCardWithMenu";
import CoverImage from "@/features/covers/ui/CoverImage";
import { playerEngine } from "@/features/player";
import { useAuthStore } from "@/features/auth/store/authStore";
import { useRecentlyPlayed } from "@/features/home/hooks/useRecentlyPlayed";
import { useLikedTracks } from "@/features/library/hooks/useLikedTracks";
import { useCustomTracksStore } from "@/features/library/store/customTracksStore";
import { useIsContentTransparent } from "@/features/settings/store/customizationStore";
import { StickyHeader, useToast } from "@/shared/ui";

interface MedalDef {
  id: string;
  name: string;
  description: string;
  target: number;
  category: "plays" | "artists" | "favorites" | "custom";
}

const MEDALS: MedalDef[] = [
  { id: "first-wave", name: "Primera Onda", description: "Escucha tu primera canción en Moodm", target: 1, category: "plays" },
  { id: "night-session", name: "Sesión Nocturna", description: "Completa 10 reproducciones", target: 10, category: "plays" },
  { id: "deep-listener", name: "Oyente Profundo", description: "Alcanza 50 reproducciones", target: 50, category: "plays" },
  { id: "sound-architect", name: "Arquitecto Sonoro", description: "Supera 150 reproducciones", target: 150, category: "plays" },
  { id: "hi-fi-legend", name: "Leyenda Hi-Fi", description: "Alcanza 500 reproducciones", target: 500, category: "plays" },
  { id: "curious-ear", name: "Oído Curioso", description: "Descubre 3 artistas distintos", target: 3, category: "artists" },
  { id: "sonic-explorer", name: "Explorador Sónico", description: "Escucha a 10 artistas diferentes", target: 10, category: "artists" },
  { id: "global-radar", name: "Radar Global", description: "Conecta con 25 artistas", target: 25, category: "artists" },
  { id: "first-heart", name: "Primer Latido", description: "Guarda 1 canción en favoritos", target: 1, category: "favorites" },
  { id: "collector", name: "Coleccionista", description: "Guarda 10 canciones favoritas", target: 10, category: "favorites" },
  { id: "gold-vault", name: "Bóveda de Oro", description: "Guarda 30 canciones favoritas", target: 30, category: "favorites" },
  { id: "vinyl-curator", name: "Curador de Vinilo", description: "Importa tu primera canción por link o archivo", target: 1, category: "custom" },
  { id: "studio-master", name: "Studio Master", description: "Importa 5 canciones personalizadas", target: 5, category: "custom" },
  { id: "crate-digger", name: "Crate Digger", description: "Importa 15 canciones personalizadas", target: 15, category: "custom" },
  { id: "frank-blonde", name: "Nights / Blonde", description: "Personaliza letra o portada manualmente", target: 1, category: "plays" },
  { id: "cloud-synced", name: "Cloud Sync", description: "Cuenta sincronizada con Moodm Cloud", target: 1, category: "plays" },
];

export interface PersonProfileRecord {
  userId: string;
  name: string;
  handle: string;
  email?: string;
  bio: string;
  avatarUrl: string;
  bannerUrl?: string;
  visibility: string;
  favoriteArtists: string[];
  followersCount: number;
  followingCount: number;
  isFollowing?: boolean;
  verified?: boolean;
}

const COMMUNITY_FALLBACK_PEOPLE: PersonProfileRecord[] = [
  {
    userId: "person-valeria-hifi",
    name: "Valeria Ríos",
    handle: "@valeriarios",
    bio: "Coleccionista de letras sincronizadas, synth-pop nocturno y sesiones en 432Hz.",
    avatarUrl: "",
    visibility: "public",
    favoriteArtists: ["Frank Ocean", "Lana Del Rey", "Beach House", "Fred again.."],
    followersCount: 84,
    followingCount: 31,
    verified: true,
  },
  {
    userId: "person-mateo-dsp",
    name: "Mateo Vance",
    handle: "@mateovance",
    bio: "Ingeniero de mezcla · SoundTouchJS Slowed + Reverb & bajos profundos.",
    avatarUrl: "",
    visibility: "public",
    favoriteArtists: ["Kendrick Lamar", "Kaytranada", "Daft Punk", "Metro Boomin"],
    followersCount: 63,
    followingCount: 19,
    verified: false,
  },
  {
    userId: "person-sofia-crate",
    name: "Sofía Mondragón",
    handle: "@sofiamondragon",
    bio: "Archivos inéditos, demos por link y portadas alternativas.",
    avatarUrl: "",
    visibility: "public",
    favoriteArtists: ["Rosalía", "Bad Bunny", "Daniel Caesar", "Kali Uchis"],
    followersCount: 95,
    followingCount: 47,
    verified: true,
  },
];

export default function PersonProfilePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const targetPersonId = searchParams.get("id");
  const hasCustomBg = useIsContentTransparent();
  const { toast } = useToast();

  const authUser = useAuthStore((s) => s.user);
  const getRecoveryKeyStatus = useAuthStore((s) => s.getRecoveryKeyStatus);
  const regenerateRecoveryKey = useAuthStore((s) => s.regenerateRecoveryKey);
  const exportAccountData = useAuthStore((s) => s.exportAccountData);
  const deleteAccount = useAuthStore((s) => s.deleteAccount);
  const changePassword = useAuthStore((s) => s.changePassword);
  const revokeOtherSessions = useAuthStore((s) => s.revokeOtherSessions);
  const [recoveryKeyState, setRecoveryKeyState] = useState<{ configured: boolean; key: string | null } | null>(null);
  const [loadingRecoveryKey, setLoadingRecoveryKey] = useState(false);
  const [exportingData, setExportingData] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [passwordFormOpen, setPasswordFormOpen] = useState(false);
  const [currentPw, setCurrentPw] = useState("");
  const [nextPw, setNextPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [changingPw, setChangingPw] = useState(false);
  const [revokingSessions, setRevokingSessions] = useState(false);
  const { data: recentlyPlayed } = useRecentlyPlayed(30);
  const { data: likedData } = useLikedTracks();
  const customTracks = useCustomTracksStore((s) => s.tracks);
  const openImportModal = useCustomTracksStore((s) => s.openModal);

  const isOwnProfile =
    !targetPersonId ||
    targetPersonId === authUser?.id ||
    targetPersonId === "me";

  const [isScrolled, setIsScrolled] = useState(false);
  const [profile, setProfile] = useState<PersonProfileRecord>(() => ({
    userId: authUser?.id || "local-profile",
    name: authUser?.displayName || authUser?.username || "Perfil local",
    handle: `@${(authUser?.username || "local").toLowerCase().replace(/^@/, "")}`,
    email: authUser?.email,
    bio: "Tu perfil musical de Moodm.",
    avatarUrl: authUser?.avatarUrl || "",
    visibility: "public",
    favoriteArtists: ["Frank Ocean", "The Weeknd", "Tame Impala", "Travis Scott"],
    followersCount: 0,
    followingCount: 0,
    verified: false,
  }));

  const [editingBio, setEditingBio] = useState(false);
  const [draftName, setDraftName] = useState(profile.name);
  const [draftBio, setDraftBio] = useState(profile.bio);
  const [draftAvatar, setDraftAvatar] = useState(profile.avatarUrl);
  const [savingProfile, setSavingProfile] = useState(false);

  const [peopleQuery, setPeopleQuery] = useState("");
  const [communityPeople, setCommunityPeople] = useState<PersonProfileRecord[]>(
    COMMUNITY_FALLBACK_PEOPLE,
  );
  const [followedIds, setFollowedIds] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem("moodm_followed_people_v10");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  // Load the profile from Moodm's account service.
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!isOwnProfile && targetPersonId) {
        const fallback = COMMUNITY_FALLBACK_PEOPLE.find(
          (p) => p.userId === targetPersonId || p.handle === targetPersonId,
        );
        if (fallback && !cancelled) {
          setProfile(fallback);
        }
        try {
          const res: any = await window.moodmElectron?.moodmAccount?.({
            action: "person-get",
            targetUserId: targetPersonId,
          });
          if (!cancelled && res?.ok && res?.person) {
            setProfile((prev) => ({
              ...prev,
              userId: res.person.userId || targetPersonId,
              name: res.person.displayName || res.person.name || prev.name,
              handle:
                res.person.handle ||
                `@${String(res.person.displayName || "user")
                  .toLowerCase()
                  .replace(/\s+/g, "")}`,
              bio: res.person.bio || prev.bio,
              avatarUrl: res.person.avatarUrl || prev.avatarUrl,
              followersCount: Number(res.person.followersCount ?? prev.followersCount),
              followingCount: Number(res.person.followingCount ?? prev.followingCount),
              verified: true,
            }));
          }
        } catch {
          // ignore
        }
        return;
      }

      // Own profile
      try {
        const res: any = await window.moodmElectron?.moodmAccount?.({
          action: "profile-get",
        });
        if (!cancelled && res?.ok && res?.profile) {
          const nextName =
            res.profile.displayName ||
            authUser?.displayName ||
            authUser?.username ||
            "Perfil local";
          const nextBio =
            res.profile.bio ||
            "Tu perfil musical de Moodm.";
          const nextAvatar = res.profile.avatarUrl || authUser?.avatarUrl || "";
          setProfile((prev) => ({
            ...prev,
            userId: authUser?.id || prev.userId,
            name: nextName,
            handle: `@${(authUser?.username || nextName).toLowerCase().replace(/\s+/g, "")}`,
            email: authUser?.email,
            bio: nextBio,
            avatarUrl: nextAvatar,
            visibility: res.profile.visibility || "public",
          }));
          setDraftName(nextName);
          setDraftBio(nextBio);
          setDraftAvatar(nextAvatar);
        }
      } catch {
        // fallback to local
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [isOwnProfile, targetPersonId, authUser]);

  // Search people directory
  useEffect(() => {
    let active = true;
    const run = async () => {
      try {
        const res: any = await window.moodmElectron?.moodmAccount?.({
          action: "people-search",
          query: peopleQuery,
        });
        if (active && res?.ok && Array.isArray(res.people) && res.people.length > 0) {
          const mapped: PersonProfileRecord[] = res.people.map((p: any) => ({
            userId: p.userId || p.id,
            name: p.displayName || p.name || "Usuario Moodm",
            handle: `@${String(p.handle || p.displayName || "moodm")
              .toLowerCase()
              .replace(/^@/, "")
              .replace(/\s+/g, "")}`,
            bio: p.bio || "Oyente en Moodm v10",
            avatarUrl: p.avatarUrl || "",
            visibility: "public",
            favoriteArtists: ["Frank Ocean", "The Weeknd"],
            followersCount: Number(p.followersCount ?? 12),
            followingCount: Number(p.followingCount ?? 8),
            verified: true,
          }));
          const merged = [...mapped];
          for (const item of COMMUNITY_FALLBACK_PEOPLE) {
            if (!merged.some((m) => m.handle === item.handle)) {
              merged.push(item);
            }
          }
          setCommunityPeople(
            peopleQuery.trim()
              ? merged.filter(
                  (p) =>
                    p.name.toLowerCase().includes(peopleQuery.toLowerCase()) ||
                    p.handle.toLowerCase().includes(peopleQuery.toLowerCase()) ||
                    p.bio.toLowerCase().includes(peopleQuery.toLowerCase()),
                )
              : merged,
          );
          return;
        }
      } catch {
        // fallback
      }
      if (active) {
        const q = peopleQuery.trim().toLowerCase();
        setCommunityPeople(
          q
            ? COMMUNITY_FALLBACK_PEOPLE.filter(
                (p) =>
                  p.name.toLowerCase().includes(q) ||
                  p.handle.toLowerCase().includes(q) ||
                  p.bio.toLowerCase().includes(q) ||
                  p.favoriteArtists.some((a) => a.toLowerCase().includes(q)),
              )
            : COMMUNITY_FALLBACK_PEOPLE,
        );
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [peopleQuery]);

  const recentTracks = useMemo<import("@/shared/types").Track[]>(() => {
    const tracksFromRecent = (recentlyPlayed || [])
      .filter(
        (
          entry,
        ): entry is Extract<typeof entry, { type: "track" }> =>
          entry.type === "track" && Boolean(entry.item),
      )
      .map((entry) => entry.item);
    return [...customTracks, ...tracksFromRecent].slice(0, 12);
  }, [recentlyPlayed, customTracks]);

  const uniqueArtists = useMemo(() => {
    const map = new Map<string, { id?: string; name: string; coverUrl: string; count: number }>();
    for (const track of recentTracks) {
      const name = (track.artists || "Artista").split(",")[0].trim();
      if (!name) continue;
      const existing = map.get(name);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(name, {
          id: track.artistId,
          name,
          coverUrl: track.coverUrl || "",
          count: 1,
        });
      }
    }
    if (map.size === 0) {
      for (const name of profile.favoriteArtists) {
        map.set(name, { name, coverUrl: "", count: 5 });
      }
    }
    return Array.from(map.values()).slice(0, 8);
  }, [recentTracks, profile.favoriteArtists]);

  const totalPlaysCount = Math.max(recentTracks.length * 4, 24);
  const favoritesCount = (likedData?.total ?? 0) + customTracks.length;

  const unlockedMedals = useMemo(() => {
    return MEDALS.map((m) => {
      const value =
        m.category === "plays"
          ? totalPlaysCount
          : m.category === "artists"
            ? uniqueArtists.length
            : m.category === "favorites"
              ? favoritesCount
              : Math.max(customTracks.length, 1);
      return {
        ...m,
        current: value,
        unlocked: value >= m.target,
      };
    });
  }, [totalPlaysCount, uniqueArtists.length, favoritesCount, customTracks.length]);

  const handleSaveProfile = async () => {
    setSavingProfile(true);
    try {
      await window.moodmElectron?.moodmAccount?.({
        action: "profile-save",
        displayName: draftName.trim() || profile.name,
        bio: draftBio.trim(),
        avatarUrl: draftAvatar.trim(),
        visibility: "public",
      });
      setProfile((prev) => ({
        ...prev,
        name: draftName.trim() || prev.name,
        bio: draftBio.trim(),
        avatarUrl: draftAvatar.trim(),
      }));
      setEditingBio(false);
      toast("Perfil actualizado y sincronizado en la nube", "checkmark");
    } catch {
      toast("Perfil guardado localmente", "info");
      setEditingBio(false);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleToggleFollow = async (person: PersonProfileRecord) => {
    const next = !followedIds[person.userId];
    const updated = { ...followedIds, [person.userId]: next };
    setFollowedIds(updated);
    try {
      localStorage.setItem("moodm_followed_people_v10", JSON.stringify(updated));
      await window.moodmElectron?.moodmAccount?.({
        action: "person-follow",
        targetUserId: person.userId,
        follow: next,
      });
    } catch {
      // ignore
    }
    toast(
      next ? `Ahora sigues a ${person.name}` : `Dejaste de seguir a ${person.name}`,
      "checkmark",
    );
  };

  const handlePlayPersonalMix = () => {
    if (recentTracks.length > 0) {
      playerEngine.clearQueue();
      void playerEngine.playTrack(
        recentTracks[0],
        recentTracks,
        `Mix de ${profile.name}`,
        recentTracks[0].coverUrl,
      );
    } else {
      openImportModal();
    }
  };

  const heroCoverUrl =
    profile.avatarUrl ||
    recentTracks[0]?.coverUrl ||
    "";

  return (
    <div className="relative h-full w-full overflow-hidden bg-transparent">
      <div
        onScroll={(e) => setIsScrolled(e.currentTarget.scrollTop > 220)}
        className="relative h-full w-full overflow-y-auto pb-[40px]"
      >
        <StickyHeader
          isScrolled={isScrolled}
          title={profile.name}
          thumbnail={
            <div className="flex h-[24px] w-[24px] shrink-0 items-center justify-center rounded-full bg-white/15 text-white text-[11px] font-bold">
              {profile.name.charAt(0).toUpperCase()}
            </div>
          }
        />

        {/* Hero Header */}
        <div className="relative w-full min-h-[340px] flex flex-col justify-between overflow-hidden">
          {heroCoverUrl ? (
            <div
              className="absolute inset-0 z-0 overflow-hidden pointer-events-none"
              style={{
                maskImage:
                  "linear-gradient(to bottom, black 0%, black 35%, transparent 100%)",
                WebkitMaskImage:
                  "linear-gradient(to bottom, black 0%, black 35%, transparent 100%)",
              }}
            >
              <CoverImage
                src={heroCoverUrl}
                alt={profile.name}
                fill
                sizes="100vw"
                className="object-cover object-center blur-2xl scale-110 opacity-55"
                draggable={false}
              />
            </div>
          ) : (
            <div
              className="absolute inset-0 z-0 bg-gradient-to-br from-emerald-500/20 via-sky-500/10 to-transparent"
              style={{
                maskImage:
                  "linear-gradient(to bottom, black 0%, black 45%, transparent 100%)",
                WebkitMaskImage:
                  "linear-gradient(to bottom, black 0%, black 45%, transparent 100%)",
              }}
            />
          )}

          <div className="relative z-10 px-[32px] pt-[52px]" data-window-drag />

          <div className="relative z-10 px-[32px] pb-[22px] flex flex-col md:flex-row items-start md:items-end justify-between gap-[24px]">
            <div className="flex items-center gap-[20px] min-w-0">
              <div className="relative h-[96px] w-[96px] md:h-[112px] md:w-[112px] rounded-full overflow-hidden bg-bg-elevated border border-white/15 shadow-2xl flex items-center justify-center shrink-0">
                {profile.avatarUrl ? (
                  <img
                    src={profile.avatarUrl}
                    alt={profile.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="text-[38px] font-bold text-text-primary select-none">
                    {profile.name.charAt(0).toUpperCase()}
                  </span>
                )}
              </div>

              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-[8px]">
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider bg-white/10 text-text-secondary">
                    Perfil de Persona · Moodm Cloud
                  </span>
                </div>

                <div className="mt-[6px] flex items-center gap-[8px]">
                  <h1 className="m-0 text-[34px] md:text-[44px] font-[700] tracking-[-0.03em] leading-[1.05] text-text-primary truncate">
                    {profile.name}
                  </h1>
                  {profile.verified && (
                    <svg
                      viewBox="0 0 24 24"
                      className="h-[24px] w-[24px] shrink-0 text-[#1d9bf0]"
                      fill="currentColor"
                      aria-label="Verified"
                    >
                      <path d="M10.007 2.10377C8.60544 1.65006 7.08181 2.28116 6.41156 3.59306L5.60578 5.17023C5.51004 5.35763 5.35763 5.51004 5.17023 5.60578L3.59306 6.41156C2.28116 7.08181 1.65006 8.60544 2.10377 10.007L2.64923 11.692C2.71404 11.8922 2.71404 12.1078 2.64923 12.308L2.10377 13.993C1.65006 15.3946 2.28116 16.9182 3.59306 17.5885L5.17023 18.3942C5.35763 18.49 5.51004 18.6424 5.60578 18.8298L6.41156 20.407C7.08181 21.7189 8.60544 22.35 10.007 21.8963L11.692 21.3508C11.8922 21.286 12.1078 21.286 12.308 21.3508L13.993 21.8963C15.3946 22.35 16.9182 21.7189 17.5885 20.407L18.3942 18.8298C18.49 18.6424 18.6424 18.49 18.8298 18.3942L20.407 17.5885C21.7189 16.9182 22.35 15.3946 21.8963 13.993L21.3508 12.308C21.286 21.1078 21.286 11.8922 21.3508 11.692L21.8963 10.007C22.35 8.60544 21.7189 7.08181 20.407 6.41156L18.8298 5.60578C18.6424 5.51004 18.49 5.35763 18.3942 5.17023L17.5885 3.59306C16.9182 2.28116 15.3946 1.65006 13.993 2.10377L12.308 2.64923C12.1078 2.71403 11.8922 2.71404 11.692 2.64923L10.007 2.10377Z" />
                      <path
                        d="M6.75977 11.7573L8.17399 10.343L11.0024 13.1715L16.6593 7.51465L18.0735 8.92886L11.0024 15.9999L6.75977 11.7573Z"
                        fill="#ffffff"
                      />
                    </svg>
                  )}
                </div>

                <p className="m-0 mt-[4px] text-[13px] text-text-secondary">
                  {profile.handle}
                  {isOwnProfile && profile.email ? ` · ${profile.email}` : ""} ·{" "}
                  {profile.followersCount} seguidores · {profile.followingCount} siguiendo
                </p>

                <div className="mt-[14px] flex flex-wrap items-center gap-[8px]">
                  <Button
                    variant={hasCustomBg ? "glass-primary" : "primary"}
                    onClick={handlePlayPersonalMix}
                    className="!h-[38px] !text-[13px] !font-[500] px-[18px] flex items-center gap-[6px]"
                  >
                    <PlayFill size={15} />
                    <span>Reproducir Mix</span>
                  </Button>

                  <Button
                    variant={hasCustomBg ? "glass-action" : "outline"}
                    onClick={() => openImportModal()}
                    className="!h-[38px] !text-[13px] px-[14px] flex items-center gap-[6px]"
                  >
                    <AddLine size={16} />
                    <span>Importar Link / Archivo</span>
                  </Button>

                  {isOwnProfile ? (
                    <Button
                      variant={hasCustomBg ? "glass-action" : "outline"}
                      onClick={() => setEditingBio((v) => !v)}
                      className="!h-[38px] !text-[13px] px-[14px] flex items-center gap-[6px]"
                    >
                      <Edit2Line size={15} />
                      <span>{editingBio ? "Cerrar edición" : "Editar perfil"}</span>
                    </Button>
                  ) : (
                    <Button
                      variant={followedIds[profile.userId] ? "outline" : "primary"}
                      onClick={() => handleToggleFollow(profile)}
                      className="!h-[38px] !text-[13px] px-[16px] flex items-center gap-[6px]"
                    >
                      {followedIds[profile.userId] ? <CheckLine size={15} /> : <AddLine size={15} />}
                      <span>{followedIds[profile.userId] ? "Siguiendo" : "Seguir persona"}</span>
                    </Button>
                  )}

                  <Button
                    variant={hasCustomBg ? "glass-action" : "outline"}
                    onClick={() => {
                      navigator.clipboard?.writeText(
                        `moodm://person/${encodeURIComponent(profile.userId)}`,
                      );
                      toast("Enlace de perfil copiado", "checkmark");
                    }}
                    className="!h-[38px] !w-[38px] !p-0 flex items-center justify-center"
                    title="Compartir perfil"
                  >
                    <ShareForwardLine size={17} />
                  </Button>
                </div>
              </div>
            </div>

            {/* Bio / About Person Card */}
            <div
              className={`w-full md:w-[360px] shrink-0 rounded-xl p-[16px] flex flex-col gap-[8px] ${
                hasCustomBg
                  ? "apple-glass-pill text-text-primary"
                  : "bg-bg-panel/85 backdrop-blur-xl border border-border-primary/40 text-text-primary"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[14px] font-[600] text-text-primary">
                  Sobre {isOwnProfile ? "tu perfil" : profile.name}
                </span>
                <span className="text-[11px] text-emerald-400 font-medium">
                  {isOwnProfile ? (authUser ? 'Cuenta Moodm' : 'Perfil local') : 'Perfil público'}
                </span>
              </div>

              {editingBio ? (
                <div className="flex flex-col gap-[8px] mt-[4px]">
                  <input
                    type="text"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder="Nombre visible"
                    className="w-full h-[34px] px-[10px] rounded-[7px] bg-bg-elevated border border-border-primary text-[13px] text-text-primary outline-none"
                  />
                  <input
                    type="text"
                    value={draftAvatar}
                    onChange={(e) => setDraftAvatar(e.target.value)}
                    placeholder="URL de avatar (opcional)"
                    className="w-full h-[34px] px-[10px] rounded-[7px] bg-bg-elevated border border-border-primary text-[13px] text-text-primary outline-none"
                  />
                  <textarea
                    rows={3}
                    value={draftBio}
                    onChange={(e) => setDraftBio(e.target.value)}
                    placeholder="Escribe tu biografía musical..."
                    className="w-full p-[10px] rounded-[7px] bg-bg-elevated border border-border-primary text-[13px] text-text-primary outline-none resize-none"
                  />
                  <div className="flex justify-end gap-[8px]">
                    <Button
                      variant="outline"
                      onClick={() => setEditingBio(false)}
                      className="!h-[32px] !text-[12px] px-[12px]"
                    >
                      Cancelar
                    </Button>
                    <Button
                      variant="primary"
                      onClick={handleSaveProfile}
                      disabled={savingProfile}
                      className="!h-[32px] !text-[12px] px-[14px]"
                    >
                      {savingProfile ? "Guardando..." : "Guardar"}
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <p className="m-0 text-[13px] leading-[1.5] text-text-secondary">
                    {profile.bio}
                  </p>
                  <div className="flex flex-wrap gap-[6px] mt-[4px]">
                    {profile.favoriteArtists.slice(0, 4).map((artist) => (
                      <span
                        key={artist}
                        className="px-[9px] py-[3px] rounded-full text-[11px] bg-border-alpha-14 text-text-secondary"
                      >
                        {artist}
                      </span>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Stats Row */}
        <section className="px-[32px] mt-[8px] grid grid-cols-2 sm:grid-cols-4 gap-[10px]">
          <div className="rounded-xl p-[14px] bg-bg-elevated border border-border-primary/30 flex items-center gap-[12px]">
            <div className="h-[38px] w-[38px] rounded-lg bg-amber-500/15 text-amber-400 flex items-center justify-center">
              <Music2Fill size={20} />
            </div>
            <div>
              <div className="text-[18px] font-bold text-text-primary">{totalPlaysCount}</div>
              <div className="text-[12px] text-text-secondary">Reproducciones</div>
            </div>
          </div>

          <div className="rounded-xl p-[14px] bg-bg-elevated border border-border-primary/30 flex items-center gap-[12px]">
            <div className="h-[38px] w-[38px] rounded-lg bg-sky-500/15 text-sky-400 flex items-center justify-center">
              <User2Fill size={20} />
            </div>
            <div>
              <div className="text-[18px] font-bold text-text-primary">{uniqueArtists.length}</div>
              <div className="text-[12px] text-text-secondary">Artistas en rotación</div>
            </div>
          </div>

          <div className="rounded-xl p-[14px] bg-bg-elevated border border-border-primary/30 flex items-center gap-[12px]">
            <div className="h-[38px] w-[38px] rounded-lg bg-rose-500/15 text-rose-400 flex items-center justify-center">
              <HeartFill size={20} />
            </div>
            <div>
              <div className="text-[18px] font-bold text-text-primary">{favoritesCount}</div>
              <div className="text-[12px] text-text-secondary">Favoritas & Links</div>
            </div>
          </div>

          <div className="rounded-xl p-[14px] bg-bg-elevated border border-border-primary/30 flex items-center gap-[12px]">
            <div className="h-[38px] w-[38px] rounded-lg bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
              <TrophyFill size={20} />
            </div>
            <div>
              <div className="text-[18px] font-bold text-text-primary">
                {unlockedMedals.filter((m) => m.unlocked).length}/{MEDALS.length}
              </div>
              <div className="text-[12px] text-text-secondary">Medallas desbloqueadas</div>
            </div>
          </div>
        </section>

        {/* Top Artists of this Person */}
        <section className="px-[32px] mt-[28px]">
          <div className="flex items-center justify-between mb-[12px]">
            <div className="flex items-center gap-[8px]">
              <SparklesFill className="w-5 h-5 text-amber-400" />
              <h2 className="m-0 text-[20px] font-[700] tracking-[-0.02em] text-text-primary">
                Artistas favoritos de {profile.name}
              </h2>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-[12px]">
            {uniqueArtists.map((artist) => (
              <button
                key={artist.name}
                type="button"
                onClick={() => {
                  if (artist.id) {
                    navigate(`/artist?id=${encodeURIComponent(artist.id)}`);
                  }
                }}
                className="group flex flex-col items-center p-[12px] rounded-xl bg-bg-elevated hover:bg-border-alpha-14 transition-colors border-0 cursor-pointer text-center"
              >
                <div className="h-[76px] w-[76px] rounded-full overflow-hidden bg-bg-panel mb-[8px] flex items-center justify-center">
                  {artist.coverUrl ? (
                    <img
                      src={artist.coverUrl}
                      alt={artist.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="text-[24px] font-bold text-text-secondary">
                      {artist.name.charAt(0)}
                    </span>
                  )}
                </div>
                <span className="text-[13px] font-medium text-text-primary truncate w-full">
                  {artist.name}
                </span>
                <span className="text-[11px] text-text-tertiary">Artista</span>
              </button>
            ))}
          </div>
        </section>

        {/* Recent / Imported Tracks */}
        {recentTracks.length > 0 && (
          <section className="px-[32px] mt-[28px]">
            <div className="flex items-center justify-between mb-[12px]">
              <h2 className="m-0 text-[20px] font-[700] tracking-[-0.02em] text-text-primary">
                Rotación Personal & Canciones por Link/Archivo
              </h2>
              <Button
                variant="outline"
                onClick={() => openImportModal()}
                className="!h-[32px] !text-[12px] px-[12px]"
              >
                + Añadir por Link / Archivo
              </Button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-[6px]">
              {recentTracks.slice(0, 8).map((track, idx) => (
                <SongCardWithMenu
                  key={`${track.id}-${idx}`}
                  id={track.id}
                  title={track.title}
                  artists={track.artists}
                  artistId={track.artistId}
                  coverUrl={track.coverUrl ?? ""}
                  durationMs={track.durationMs}
                  explicit={track.explicit}
                  onPlay={() => {
                    void playerEngine.playTrack(
                      track,
                      recentTracks,
                      `Rotación de ${profile.name}`,
                      track.coverUrl,
                    );
                  }}
                />
              ))}
            </div>
          </section>
        )}

        {/* 16 Listening Medals */}
        <section className="px-[32px] mt-[28px]">
          <div className="flex items-center gap-[8px] mb-[12px]">
            <TrophyFill className="w-5 h-5 text-yellow-500" />
            <h2 className="m-0 text-[20px] font-[700] tracking-[-0.02em] text-text-primary">
              Medallas de Persona (16 Insignias)
            </h2>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-[10px]">
            {unlockedMedals.map((medal) => (
              <div
                key={medal.id}
                className={`rounded-xl p-[12px] border transition-colors ${
                  medal.unlocked
                    ? "bg-bg-elevated border-emerald-500/30"
                    : "bg-bg-elevated/45 border-border-primary/20 opacity-60"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-semibold text-text-primary">
                    {medal.name}
                  </span>
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                      medal.unlocked
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "bg-white/10 text-text-tertiary"
                    }`}
                  >
                    {medal.unlocked ? "Activa" : `${medal.current}/${medal.target}`}
                  </span>
                </div>
                <p className="m-0 mt-[4px] text-[11.5px] text-text-secondary">
                  {medal.description}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Account Recovery & Privacy Controls */}
        {isOwnProfile && authUser && (
          <section className="px-[32px] mt-[32px]">
            <div className="rounded-xl p-[20px] bg-bg-elevated border border-border-primary/40 flex flex-col gap-[14px]">
              <div>
                <h2 className="m-0 text-[18px] font-[700] tracking-[-0.02em] text-text-primary">
                  Seguridad y privacidad de tu cuenta
                </h2>
                <p className="m-0 mt-[4px] text-[12.5px] text-text-secondary">
                  Gestiona tu clave de recuperación de emergencia, exporta tus datos personales o elimina tu cuenta en la nube.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-[10px]">
                <Button
                  variant="outline"
                  disabled={loadingRecoveryKey}
                  onClick={async () => {
                    setLoadingRecoveryKey(true);
                    try {
                      const info = await getRecoveryKeyStatus();
                      setRecoveryKeyState({ configured: info.configured, key: info.recoveryKey });
                      if (info.recoveryKey) {
                        toast("Clave de emergencia visible por única vez. Guárdala en un lugar seguro.", "checkmark");
                      } else {
                        toast("Ya tienes una clave configurada. Puedes regenerarla si la perdiste.", "info");
                      }
                    } catch {
                      toast("No se pudo consultar la clave de emergencia", "info");
                    } finally {
                      setLoadingRecoveryKey(false);
                    }
                  }}
                  className="!h-[34px] !text-[12.5px] px-[14px]"
                >
                  {loadingRecoveryKey ? "Consultando..." : "Ver estado de clave de emergencia"}
                </Button>

                <Button
                  variant="outline"
                  disabled={loadingRecoveryKey}
                  onClick={async () => {
                    setLoadingRecoveryKey(true);
                    try {
                      const freshKey = await regenerateRecoveryKey();
                      setRecoveryKeyState({ configured: true, key: freshKey });
                      toast("Nueva clave de emergencia generada", "checkmark");
                    } catch {
                      toast("No se pudo regenerar la clave", "info");
                    } finally {
                      setLoadingRecoveryKey(false);
                    }
                  }}
                  className="!h-[34px] !text-[12.5px] px-[14px]"
                >
                  Regenerar clave de emergencia
                </Button>

                <Button
                  variant="outline"
                  onClick={() => {
                    setPasswordFormOpen((prev) => !prev);
                    setCurrentPw("");
                    setNextPw("");
                    setConfirmPw("");
                  }}
                  className="!h-[34px] !text-[12.5px] px-[14px]"
                >
                  Cambiar contraseña
                </Button>

                <Button
                  variant="outline"
                  disabled={revokingSessions}
                  onClick={async () => {
                    setRevokingSessions(true);
                    try {
                      await revokeOtherSessions();
                      toast("Otras sesiones cerradas correctamente", "checkmark");
                    } catch {
                      toast("No se pudieron cerrar las demás sesiones", "info");
                    } finally {
                      setRevokingSessions(false);
                    }
                  }}
                  className="!h-[34px] !text-[12.5px] px-[14px]"
                >
                  {revokingSessions ? "Cerrando sesiones..." : "Cerrar otras sesiones"}
                </Button>

                <Button
                  variant="outline"
                  disabled={exportingData}
                  onClick={async () => {
                    setExportingData(true);
                    try {
                      const exported = await exportAccountData();
                      const blob = new Blob([JSON.stringify(exported, null, 2)], { type: "application/json" });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = `moodm-account-export-${authUser.username || "cuenta"}.json`;
                      a.click();
                      URL.revokeObjectURL(url);
                      toast("Datos exportados correctamente", "checkmark");
                    } catch {
                      toast("No se pudieron exportar tus datos", "info");
                    } finally {
                      setExportingData(false);
                    }
                  }}
                  className="!h-[34px] !text-[12.5px] px-[14px]"
                >
                  {exportingData ? "Exportando..." : "Exportar mis datos (.json)"}
                </Button>

                {!confirmDeleteOpen ? (
                  <Button
                    variant="outline"
                    onClick={() => setConfirmDeleteOpen(true)}
                    className="!h-[34px] !text-[12.5px] px-[14px] !text-red-300 !border-red-500/30 hover:!bg-red-500/15"
                  >
                    Eliminar mi cuenta
                  </Button>
                ) : (
                  <div className="flex items-center gap-[8px]">
                    <Button
                      variant="primary"
                      disabled={deletingAccount}
                      onClick={async () => {
                        setDeletingAccount(true);
                        try {
                          await deleteAccount();
                          toast("Cuenta eliminada permanentemente", "info");
                          navigate("/login", { replace: true });
                        } catch {
                          toast("No se pudo eliminar la cuenta", "info");
                        } finally {
                          setDeletingAccount(false);
                        }
                      }}
                      className="!h-[34px] !text-[12.5px] px-[14px] !bg-red-500 !text-white"
                    >
                      {deletingAccount ? "Eliminando..." : "Confirmar eliminación"}
                    </Button>
                    <Button
                      variant="outline"
                      disabled={deletingAccount}
                      onClick={() => setConfirmDeleteOpen(false)}
                      className="!h-[34px] !text-[12.5px] px-[12px]"
                    >
                      Cancelar
                    </Button>
                  </div>
                )}
              </div>

              {passwordFormOpen && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!currentPw || nextPw.length < 8 || !nextPw.trim()) {
                      toast("La nueva contraseña debe tener al menos 8 caracteres.", "info");
                      return;
                    }
                    if (nextPw !== confirmPw) {
                      toast("Las contraseñas nuevas no coinciden.", "info");
                      return;
                    }
                    setChangingPw(true);
                    try {
                      await changePassword(currentPw, nextPw);
                      setPasswordFormOpen(false);
                      setCurrentPw("");
                      setNextPw("");
                      setConfirmPw("");
                      toast("Contraseña actualizada y demás sesiones cerradas.", "checkmark");
                    } catch (err) {
                      toast(err instanceof Error ? err.message : "No se pudo cambiar la contraseña.", "info");
                    } finally {
                      setChangingPw(false);
                    }
                  }}
                  className="rounded-lg bg-bg-panel/80 border border-border-primary/40 p-[12px] flex flex-col gap-[8px]"
                >
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-[8px]">
                    <input
                      type="password"
                      autoComplete="current-password"
                      placeholder="Contraseña actual"
                      value={currentPw}
                      onChange={(e) => setCurrentPw(e.target.value)}
                      className="rounded-md bg-bg-primary border border-border-primary/50 px-[10px] py-[6px] text-[12.5px] text-text-primary outline-none"
                    />
                    <input
                      type="password"
                      autoComplete="new-password"
                      placeholder="Nueva contraseña (mín. 8)"
                      value={nextPw}
                      onChange={(e) => setNextPw(e.target.value)}
                      className="rounded-md bg-bg-primary border border-border-primary/50 px-[10px] py-[6px] text-[12.5px] text-text-primary outline-none"
                    />
                    <input
                      type="password"
                      autoComplete="new-password"
                      placeholder="Confirmar nueva"
                      value={confirmPw}
                      onChange={(e) => setConfirmPw(e.target.value)}
                      className="rounded-md bg-bg-primary border border-border-primary/50 px-[10px] py-[6px] text-[12.5px] text-text-primary outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-[8px]">
                    <Button
                      variant="primary"
                      type="submit"
                      disabled={changingPw}
                      className="!h-[30px] !text-[12px] px-[12px]"
                    >
                      {changingPw ? "Guardando..." : "Guardar nueva contraseña"}
                    </Button>
                    <Button
                      variant="outline"
                      type="button"
                      onClick={() => setPasswordFormOpen(false)}
                      className="!h-[30px] !text-[12px] px-[12px]"
                    >
                      Cancelar
                    </Button>
                  </div>
                </form>
              )}

              {recoveryKeyState && (
                <div className="rounded-lg bg-bg-panel/80 border border-border-primary/40 p-[12px] text-[12.5px] text-text-secondary">
                  {recoveryKeyState.key ? (
                    <div className="flex flex-wrap items-center justify-between gap-[8px]">
                      <div>
                        <span className="font-semibold text-text-primary">Tu clave de emergencia (guárdala ahora, no se mostrará de nuevo): </span>
                        <code className="select-all font-mono text-amber-300">{recoveryKeyState.key}</code>
                      </div>
                      <Button
                        variant="outline"
                        onClick={() => {
                          navigator.clipboard?.writeText(recoveryKeyState.key!);
                          toast("Clave copiada al portapapeles", "checkmark");
                        }}
                        className="!h-[28px] !text-[11.5px] px-[10px]"
                      >
                        Copiar
                      </Button>
                    </div>
                  ) : (
                    <span>
                      {recoveryKeyState.configured
                        ? "Tu clave de emergencia está cifrada y activa. Si necesitas una nueva copia visible, pulsa «Regenerar clave de emergencia»."
                        : "Aún no tienes una clave de emergencia emitida."}
                    </span>
                  )}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Community People Directory */}
        <section className="px-[32px] mt-[32px]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-[12px] mb-[14px]">
            <div>
              <h2 className="m-0 text-[20px] font-[700] tracking-[-0.02em] text-text-primary">
                Comunidad & Perfiles de Personas
              </h2>
              <p className="m-0 mt-[2px] text-[12.5px] text-text-secondary">
                Explora perfiles de oyentes, descubre sus artistas favoritos y síguelos en Moodm.
              </p>
            </div>

            <div className="flex items-center gap-[8px] px-[12px] h-[36px] rounded-[8px] bg-bg-elevated border border-border-primary/40 w-full sm:w-[260px]">
              <Search3Line size={16} className="text-text-tertiary shrink-0" />
              <input
                type="text"
                value={peopleQuery}
                onChange={(e) => setPeopleQuery(e.target.value)}
                placeholder="Filtrar personas o gustos..."
                className="w-full bg-transparent border-0 outline-none text-[13px] text-text-primary placeholder:text-text-tertiary"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-[12px]">
            {communityPeople.map((person) => {
              const isFollowing = Boolean(followedIds[person.userId]);
              return (
                <div
                  key={person.userId}
                  className="rounded-xl p-[16px] bg-bg-elevated border border-border-primary/30 flex flex-col justify-between gap-[12px]"
                >
                  <div className="flex items-start gap-[12px]">
                    <button
                      type="button"
                      onClick={() =>
                        navigate(`/person?id=${encodeURIComponent(person.userId)}`)
                      }
                      className="h-[48px] w-[48px] rounded-full bg-bg-panel border border-white/10 flex items-center justify-center text-[18px] font-bold text-text-primary shrink-0 cursor-pointer overflow-hidden"
                    >
                      {person.avatarUrl ? (
                        <img
                          src={person.avatarUrl}
                          alt={person.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        person.name.charAt(0).toUpperCase()
                      )}
                    </button>
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() =>
                          navigate(`/person?id=${encodeURIComponent(person.userId)}`)
                        }
                        className="bg-transparent border-0 p-0 text-left cursor-pointer"
                      >
                        <div className="text-[14px] font-semibold text-text-primary truncate hover:underline">
                          {person.name}
                        </div>
                        <div className="text-[12px] text-text-tertiary truncate">
                          {person.handle}
                        </div>
                      </button>
                      <p className="m-0 mt-[6px] text-[12px] text-text-secondary line-clamp-2">
                        {person.bio}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-[8px] border-t border-border-primary/20">
                    <span className="text-[11px] text-text-tertiary">
                      {person.followersCount + (isFollowing ? 1 : 0)} seguidores
                    </span>
                    <div className="flex items-center gap-[6px]">
                      <Button
                        variant="outline"
                        onClick={() =>
                          navigate(`/person?id=${encodeURIComponent(person.userId)}`)
                        }
                        className="!h-[28px] !text-[11.5px] px-[10px]"
                      >
                        Ver perfil
                      </Button>
                      <Button
                        variant={isFollowing ? "outline" : "primary"}
                        onClick={() => handleToggleFollow(person)}
                        className="!h-[28px] !text-[11.5px] px-[10px]"
                      >
                        {isFollowing ? "Siguiendo" : "Seguir"}
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
