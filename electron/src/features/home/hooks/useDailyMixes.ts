import { useEffect, useState } from "react";
import { api, toClientTrack, mediaUrl } from "@/shared/api";
import { queryCache } from "@/shared/cache/queryCache";
import type { Track } from "@/shared/types";
import type { CollectionPageData } from "@/features/collection/hooks/useCollection";
import { buildAdaptiveDailyMixes } from "@/features/moodm/moodmAiEngine";

export interface DailyMix {
  id: string;
  title: string;
  description: string;
  clusterArtists: string[];
  coverUrl?: string;
  trackCount: number;
  tracks: Track[];
}

export function getDailyMixArtists(
  clusterArtists?: string[],
  tracks?: Track[],
  targetCount: number = 4,
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  const addName = (raw?: string) => {
    if (!raw) return;
    const name = raw.trim();
    if (!name || name.toLowerCase() === "unknown" || seen.has(name.toLowerCase())) {
      return;
    }
    seen.add(name.toLowerCase());
    result.push(name);
  };

  if (Array.isArray(clusterArtists)) {
    for (const name of clusterArtists) {
      addName(name);
      if (result.length >= targetCount) return result;
    }
  }

  if (Array.isArray(tracks)) {
    for (const track of tracks) {
      if (track.artistList && track.artistList.length > 0) {
        for (const a of track.artistList) {
          addName(a.name);
          if (result.length >= targetCount) return result;
        }
      } else if (track.artists) {
        const parts = track.artists.split(",").map((p) => p.trim()).filter(Boolean);
        for (const part of parts) {
          addName(part);
          if (result.length >= targetCount) return result;
        }
      }
    }
  }

  return result;
}

const cache = { data: [] as DailyMix[], timestamp: 0 };
const CACHE_TTL = 120_000;

function getFallbackMixes(): DailyMix[] {
  const blondTracks: Track[] = [
    { id: "fo_nights", title: "Nights", artists: "Frank Ocean", coverUrl: "/images/frank-ocean-blonde.png", durationMs: 307000, playCount: 42, album: { id: "blonde", title: "Blonde" } },
    { id: "fo_pink_white", title: "Pink + White", artists: "Frank Ocean", coverUrl: "/images/frank-ocean-blonde.png", durationMs: 184000, playCount: 38, album: { id: "blonde", title: "Blonde" } },
    { id: "fo_ivy", title: "Ivy", artists: "Frank Ocean", coverUrl: "/images/frank-ocean-blonde.png", durationMs: 249000, playCount: 29, album: { id: "blonde", title: "Blonde" } },
    { id: "fo_self_control", title: "Self Control", artists: "Frank Ocean", coverUrl: "/images/frank-ocean-blonde.png", durationMs: 254000, playCount: 35, album: { id: "blonde", title: "Blonde" } },
    { id: "fo_white_ferrari", title: "White Ferrari", artists: "Frank Ocean", coverUrl: "/images/frank-ocean-blonde.png", durationMs: 248000, playCount: 31, album: { id: "blonde", title: "Blonde" } },
  ];
  const channelTracks: Track[] = [
    { id: "fo_thinkin_bout_you", title: "Thinkin Bout You", artists: "Frank Ocean", coverUrl: "/images/frank-ocean-blonde.png", durationMs: 200000, playCount: 45, album: { id: "channel_orange", title: "Channel Orange" } },
    { id: "fo_lost", title: "Lost", artists: "Frank Ocean", coverUrl: "/images/frank-ocean-blonde.png", durationMs: 234000, playCount: 40, album: { id: "channel_orange", title: "Channel Orange" } },
    { id: "fo_pyramids", title: "Pyramids", artists: "Frank Ocean", coverUrl: "/images/frank-ocean-blonde.png", durationMs: 592000, playCount: 22, album: { id: "channel_orange", title: "Channel Orange" } },
    { id: "fo_super_rich_kids", title: "Super Rich Kids", artists: "Frank Ocean", coverUrl: "/images/frank-ocean-blonde.png", durationMs: 304000, playCount: 27, album: { id: "channel_orange", title: "Channel Orange" } },
  ];
  const nostalgiaTracks: Track[] = [
    { id: "fo_novacane", title: "Novacane", artists: "Frank Ocean", coverUrl: "/images/frank-ocean-blonde.png", durationMs: 302000, playCount: 33, album: { id: "nostalgia_ultra", title: "nostalgia, ULTRA" } },
    { id: "fo_swim_good", title: "Swim Good", artists: "Frank Ocean", coverUrl: "/images/frank-ocean-blonde.png", durationMs: 257000, playCount: 28, album: { id: "nostalgia_ultra", title: "nostalgia, ULTRA" } },
    { id: "fo_we_all_try", title: "We All Try", artists: "Frank Ocean", coverUrl: "/images/frank-ocean-blonde.png", durationMs: 172000, playCount: 21, album: { id: "nostalgia_ultra", title: "nostalgia, ULTRA" } },
  ];
  return [
    {
      id: "mix-frank-blonde",
      title: "Daily Mix 1 · Blonde & Melancholia",
      description: "Frank Ocean, ambient R&B y armonías de noche.",
      clusterArtists: ["Frank Ocean", "André 3000", "Beyoncé"],
      coverUrl: "/images/frank-ocean-blonde.png",
      trackCount: blondTracks.length,
      tracks: blondTracks,
    },
    {
      id: "mix-frank-channel",
      title: "Daily Mix 2 · Channel Orange & Soul",
      description: "R&B contemporáneo, sintetizadores cálidos y relatos.",
      clusterArtists: ["Frank Ocean", "Earl Sweatshirt", "John Mayer"],
      coverUrl: "/images/frank-ocean-blonde.png",
      trackCount: channelTracks.length,
      tracks: channelTracks,
    },
    {
      id: "mix-frank-nostalgia",
      title: "Daily Mix 3 · nostalgia & Acústico",
      description: "Clásicos tempranos, cintas de casete y producción íntima.",
      clusterArtists: ["Frank Ocean", "The Lonny Breaux Collection"],
      coverUrl: "/images/frank-ocean-blonde.png",
      trackCount: nostalgiaTracks.length,
      tracks: nostalgiaTracks,
    },
  ];
}

export function useDailyMixes() {
  const [data, setData] = useState<DailyMix[]>(() => {
    return cache.data.length > 0 ? cache.data : getFallbackMixes();
  });
  const [isLoading, setIsLoading] = useState(() => cache.data.length === 0);

  useEffect(() => {
    if (cache.data.length > 0 && Date.now() - cache.timestamp < CACHE_TTL) {
      setData(cache.data);
      setIsLoading(false);
      return;
    }

    let active = true;
    const resolveLocalAdaptiveMixes = async (): Promise<DailyMix[]> => {
      const base = getFallbackMixes();
      try {
        const agentFn = typeof window !== "undefined" ? window.moodmElectron?.moodmAgent : undefined;
        if (!agentFn) return base;
        const library: any = await agentFn("library");
        const sessions = Array.isArray(library?.Sessions) ? library.Sessions : [];
        const favorites = Array.isArray(library?.Favorites) ? library.Favorites : [];
        return buildAdaptiveDailyMixes(sessions, favorites, base);
      } catch {
        return base;
      }
    };

    api
      .getDailyMixes()
      .then(async (res) => {
        if (!active) return;
        const mixes: DailyMix[] = (res.items || []).map((mix) => {
          const clientTracks = (mix.tracks || []).map((t) => toClientTrack(t));
          const primaryCover =
            mix.cover?.url ? mediaUrl(mix.cover.url) :
            (clientTracks[0]?.coverUrl ||
            clientTracks[1]?.coverUrl);

          const computedArtists = getDailyMixArtists(mix.clusterArtists, clientTracks, 4);

          const mixItem: DailyMix = {
            id: mix.id,
            title: mix.title,
            description: mix.description,
            clusterArtists: computedArtists,
            coverUrl: primaryCover,
            trackCount: mix.trackCount || clientTracks.length,
            tracks: clientTracks,
          };

          // Pre-cache collection playlist page so clicking opens instantly
          const collectionData: CollectionPageData = {
            type: "playlist",
            title: mix.title,
            author: computedArtists.length > 0 ? computedArtists.join(", ") : "Daily Mix",
            description: mix.description,
            coverUrl: primaryCover || "",
            tracks: clientTracks,
          };
          queryCache.set(`collection:playlist:${mix.id}`, collectionData);

          return mixItem;
        });

        const finalMixes = mixes.length > 0 ? mixes : await resolveLocalAdaptiveMixes();
        if (!active) return;
        cache.data = finalMixes;
        cache.timestamp = Date.now();
        setData(finalMixes);
      })
      .catch(async () => {
        if (active) {
          const fallback = await resolveLocalAdaptiveMixes();
          if (!active) return;
          cache.data = fallback;
          cache.timestamp = Date.now();
          setData(fallback);
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return { data, isLoading };
}
