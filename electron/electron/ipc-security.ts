import fs from "node:fs";
import path from "node:path";

const ALLOWED_EXTERNAL_DOMAINS = [
  "moodm.app",
  "societext.workers.dev",
  "t.me",
  "spotify.com",
  "apple.com",
  "youtube.com",
  "youtu.be",
  "github.com",
  "soundcloud.com",
  "genius.com",
  "last.fm",
  "deezer.com",
  "tidal.com",
  "google.com",
  "musicbrainz.org",
  "discogs.com",
  "wikipedia.org",
  "discord.gg",
  "discord.com",
  "x.com",
  "twitter.com",
  "instagram.com",
] as const;

/**
 * Validates that an external URL opened via shell.openExternal uses strictly HTTPS,
 * contains no embedded credentials, and targets an allowlisted host.
 */
export function isAllowedExternalUrl(rawUrl: string): boolean {
  const candidate = String(rawUrl || "").trim();
  if (!candidate) return false;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (!host) return false;
    return ALLOWED_EXTERNAL_DOMAINS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`),
    );
  } catch {
    return false;
  }
}

/**
 * Resolves a filesystem path to its canonical real path if it exists on disk.
 */
export function canonicalizeExistingPath(rawPath: string): string | null {
  const cleaned = String(rawPath || "").trim();
  if (!cleaned || cleaned.includes("\0")) return null;
  try {
    const resolved = path.resolve(cleaned);
    if (!fs.existsSync(resolved)) return null;
    return fs.realpathSync(resolved);
  } catch {
    return null;
  }
}

/**
 * Checks whether targetPath resolves strictly inside one of the allowed base directories.
 */
export function isPathInsideBaseDirs(targetPath: string, baseDirs: string[]): boolean {
  const canonicalTarget = canonicalizeExistingPath(targetPath);
  if (!canonicalTarget) return false;
  const isWin = process.platform === "win32";

  for (const base of baseDirs) {
    const canonicalBase = canonicalizeExistingPath(base);
    if (!canonicalBase) continue;
    const targetCompare = isWin ? canonicalTarget.toLowerCase() : canonicalTarget;
    const baseCompare = isWin ? canonicalBase.toLowerCase() : canonicalBase;
    if (targetCompare === baseCompare) return true;
    const rel = path.relative(baseCompare, targetCompare);
    if (rel && !rel.startsWith("..") && !path.isAbsolute(rel)) {
      return true;
    }
  }
  return false;
}

/**
 * Resolves a safe folder or item path for OS shell opening, allowing only explicitly
 * recorded exports or items strictly within Moodm-managed user directories.
 */
export function resolveSafeOpenTarget(
  customPath: string | undefined,
  lastSavedExportPath: string | null,
  allowedBaseDirs: string[],
): string | null {
  const candidate = customPath ? String(customPath).trim() : "";
  if (candidate) {
    const canonicalCandidate = canonicalizeExistingPath(candidate);
    if (canonicalCandidate) {
      if (lastSavedExportPath) {
        const canonicalLast = canonicalizeExistingPath(lastSavedExportPath);
        if (canonicalLast && canonicalLast === canonicalCandidate) {
          return canonicalCandidate;
        }
      }
      if (isPathInsideBaseDirs(canonicalCandidate, allowedBaseDirs)) {
        return canonicalCandidate;
      }
    }
    return null;
  }

  if (lastSavedExportPath) {
    const canonicalLast = canonicalizeExistingPath(lastSavedExportPath);
    if (canonicalLast && isPathInsideBaseDirs(canonicalLast, [...allowedBaseDirs, ...deriveParentDirs(allowedBaseDirs)])) {
      return canonicalLast;
    }
  }
  return null;
}

function deriveParentDirs(dirs: string[]): string[] {
  return dirs.map((d) => path.dirname(d));
}
