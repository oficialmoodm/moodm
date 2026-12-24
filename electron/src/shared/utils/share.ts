// base url of the share-link redirector (local testing: http://localhost:1193)
import { MOODM_WEB_ORIGIN } from "@/shared/api/endpoints";

export const SHARE_BASE_URL = MOODM_WEB_ORIGIN;

export type ShareEntityType = "artist" | "album" | "playlist" | "track";

// builds a public share link, the redirector bounces it to the moodm:// deeplink
export function buildShareUrl(type: ShareEntityType, id: string): string {
  return `${SHARE_BASE_URL}/${type}?id=${encodeURIComponent(id)}`;
}
