import type { Locale } from "./locale";
import { UI_PHRASE_TABLE, type SupportedAppLocale } from "./moodmDictionary";
import { DYNAMIC_PHRASE_RULES, EXTENDED_UI_PHRASES, type PhraseRow, type TargetLocale } from "./moodmExtendedPhrases";

const originalTextNodes = new WeakMap<Text, string>();
const originalAttrs = new WeakMap<Element, Record<string, string>>();

const TARGET_ATTRS = ["placeholder", "title", "aria-label"] as const;

// Build fast normalized lookup table (exact + case-insensitive) once at module load
const EXACT_MAP = new Map<string, PhraseRow>();
const LOWER_MAP = new Map<string, PhraseRow>();

for (const table of [UI_PHRASE_TABLE, EXTENDED_UI_PHRASES]) {
  for (const [key, row] of Object.entries(table)) {
    const clean = key.replace(/\s+/g, " ").trim();
    EXACT_MAP.set(clean, row);
    LOWER_MAP.set(clean.toLocaleLowerCase("es"), row);
  }
}

function resolveTargetLocale(locale: Locale): SupportedAppLocale {
  if (
    locale === "es" ||
    locale === "en" ||
    locale === "pt" ||
    locale === "it" ||
    locale === "fr" ||
    locale === "de" ||
    locale === "ko" ||
    locale === "ja"
  ) {
    return locale;
  }
  return "en";
}

function lookupSingleSegment(segment: string, target: TargetLocale): string | null {
  const clean = segment.replace(/\s+/g, " ").trim();
  if (!clean) return null;

  const exact = EXACT_MAP.get(clean);
  if (exact) return exact[target];

  const lower = LOWER_MAP.get(clean.toLocaleLowerCase("es"));
  if (lower) return lower[target];

  // Try stripping trailing punctuation (:, …, →) and re-applying it
  const punctMatch = clean.match(/^(.+?)(\s*(?:→|:|…))$/);
  if (punctMatch) {
    const base = punctMatch[1].trim();
    const suffix = punctMatch[2];
    const baseHit = EXACT_MAP.get(base) ?? LOWER_MAP.get(base.toLocaleLowerCase("es"));
    if (baseHit) {
      return `${baseHit[target]}${suffix}`;
    }
  }

  for (const rule of DYNAMIC_PHRASE_RULES) {
    const m = rule.regex.exec(clean);
    if (m) return rule.format(m, target);
  }

  return null;
}

export function translateUiText(raw: string, target: SupportedAppLocale): string {
  if (target === "es") return raw;
  const trimmed = raw.trim();
  if (!trimmed) return raw;

  const direct = lookupSingleSegment(trimmed, target);
  if (direct) {
    return raw.replace(trimmed, direct);
  }

  // Support compound labels separated by " · " (e.g. "42 canciones · Tu cuenta")
  if (trimmed.includes(" · ")) {
    const parts = trimmed.split(" · ");
    let changed = false;
    const translatedParts = parts.map((p) => {
      const hit = lookupSingleSegment(p, target);
      if (hit) {
        changed = true;
        return hit;
      }
      return p;
    });
    if (changed) {
      return raw.replace(trimmed, translatedParts.join(" · "));
    }
  }

  return raw;
}

function isInsideExcludedSubtree(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === "SCRIPT" || tag === "STYLE" || tag === "CODE" || tag === "PRE" || tag === "TEXTAREA") {
    return true;
  }
  // Never observe or mutate live synced lyrics nodes so lyrics stay 60 FPS stutter-free
  if (typeof el.closest === "function") {
    if (el.closest(".am-lyrics-container, .immersive-lyrics-scroll-panel, [data-no-i18n='true']")) {
      return true;
    }
  }
  return false;
}

function processTextNode(node: Text, target: SupportedAppLocale): void {
  if (isInsideExcludedSubtree(node.parentElement)) return;
  const current = node.nodeValue ?? "";
  let original = originalTextNodes.get(node);
  if (original === undefined) {
    if (target === "es") return;
    const probe = translateUiText(current, target);
    if (probe !== current) {
      original = current;
      originalTextNodes.set(node, original);
      node.nodeValue = probe;
    }
    return;
  }
  const next = translateUiText(original, target);
  if (node.nodeValue !== next) {
    node.nodeValue = next;
  }
}

function processElementAttrs(el: Element, target: SupportedAppLocale): void {
  if (isInsideExcludedSubtree(el)) return;
  let saved = originalAttrs.get(el);
  for (const attr of TARGET_ATTRS) {
    const val = el.getAttribute(attr);
    if (!val) continue;
    if (!saved || saved[attr] === undefined) {
      if (target === "es") continue;
      const probe = translateUiText(val, target);
      if (probe !== val) {
        if (!saved) {
          saved = {};
          originalAttrs.set(el, saved);
        }
        saved[attr] = val;
        el.setAttribute(attr, probe);
      }
      continue;
    }
    const next = translateUiText(saved[attr], target);
    if (val !== next) {
      el.setAttribute(attr, next);
    }
  }
}

export function applyDomTranslations(root: Node, locale: Locale): void {
  if (typeof document === "undefined" || !root) return;
  const target = resolveTargetLocale(locale);
  if (root.nodeType === Node.TEXT_NODE) {
    processTextNode(root as Text, target);
    return;
  }
  if (root.nodeType === Node.ELEMENT_NODE && isInsideExcludedSubtree(root as Element)) {
    return;
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  let current: Node | null = walker.currentNode;
  while (current) {
    if (current.nodeType === Node.TEXT_NODE) {
      processTextNode(current as Text, target);
    } else if (current.nodeType === Node.ELEMENT_NODE) {
      processElementAttrs(current as Element, target);
    }
    current = walker.nextNode();
  }
}

export function observeDomTranslations(locale: Locale): () => void {
  if (typeof document === "undefined" || typeof MutationObserver === "undefined") {
    return () => {};
  }
  const root = document.getElementById("root") ?? document.body;
  if (!root) return () => {};

  applyDomTranslations(root, locale);

  // When Spanish (source language) is active, restoring originals once is enough — no ongoing observer needed.
  if (locale === "es") {
    return () => {};
  }

  let scheduled = false;
  const dirtyNodes = new Set<Node>();

  const flush = () => {
    scheduled = false;
    const batch = Array.from(dirtyNodes);
    dirtyNodes.clear();
    for (const n of batch) {
      if (document.contains(n)) {
        applyDomTranslations(n, locale);
      }
    }
  };

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type === "childList") {
        if (m.target.nodeType === Node.ELEMENT_NODE && isInsideExcludedSubtree(m.target as Element)) {
          continue;
        }
        for (const added of m.addedNodes) {
          dirtyNodes.add(added);
        }
      } else if (m.type === "characterData" && m.target) {
        if (isInsideExcludedSubtree(m.target.parentElement)) continue;
        dirtyNodes.add(m.target);
      }
    }
    if (!scheduled && dirtyNodes.size > 0) {
      scheduled = true;
      queueMicrotask(flush);
    }
  });

  observer.observe(root, { childList: true, subtree: true, characterData: true });
  return () => observer.disconnect();
}
