import type { Game, OfferSource } from '../shared/types';

/** Shared browser-like User-Agent for every network request made by the main process. */
export const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

/**
 * Numeric id ranges keep ids unique across sources while staying valid positive
 * integers below 1e9 for seen.json. GamerPower keeps its own small ids so
 * existing checked offers stay compatible.
 */
export const ID_BASE = {
  freeToKeep: 100_000_000,
  steam: 200_000_000,
  twitch: 300_000_000,
} as const;

const HASH_SPAN = 99_000_000;

function fnv1a(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** Stable numeric id derived from a string key (UUID, hash…) inside a reserved range. */
export function hashedId(base: number, key: string): number {
  return base + (fnv1a(key) % HASH_SPAN);
}

export function cleanText(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\r\n/g, '\n').trim() : '';
}

function safeCodePoint(code: number, fallback: string): string {
  try {
    return Number.isFinite(code) ? String.fromCodePoint(code) : fallback;
  } catch {
    return fallback;
  }
}

/** Decodes the HTML entities found in Steam descriptions and Twitch labels. */
export function decodeEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (match, hex: string) => safeCodePoint(parseInt(hex, 16), match))
    .replace(/&#(\d+);/g, (match, dec: string) => safeCodePoint(Number(dec), match))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

/** Lowercase, accent-free, punctuation-free form used for search, dedupe and tokens. */
export function normalizeKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function tokenSet(value: string): Set<string> {
  return new Set(
    normalizeKey(value)
      .split(' ')
      .filter((token) => token.length >= 3),
  );
}

/**
 * True when both titles share the same meaningful words, one title being a
 * subset of the other (e.g. "Avatar Legends: Tagah Character Pack" and
 * "Avatar Legends: The Fighting Game - Tagah Character Pack").
 */
export function tokensEqualOrContained(a: string, b: string): boolean {
  const first = tokenSet(a);
  const second = tokenSet(b);
  if (first.size < 2 || second.size < 2) return false;
  const [small, large] = first.size <= second.size ? [first, second] : [second, first];
  for (const token of small) {
    if (!large.has(token)) return false;
  }
  return true;
}

export function timeValue(iso: string | null): number {
  if (!iso) return 0;
  const value = Date.parse(iso);
  return Number.isNaN(value) ? 0 : value;
}

export function parseWorth(raw: unknown): { label: string | null; value: number | null } {
  const text = cleanText(raw);
  if (!text || /^(n\/?a|free|gratuit|unknown)$/i.test(text)) return { label: null, value: null };
  const match = text.match(/(\d[\d\s.,]*)/);
  let value: number | null = null;
  if (match) {
    // Handles "$1,299.99" (US), "6,99 €" (FR) and "$6.99".
    let number = match[1].replace(/\s/g, '');
    const lastComma = number.lastIndexOf(',');
    const lastDot = number.lastIndexOf('.');
    if (lastComma !== -1 && lastDot !== -1) {
      number = lastComma > lastDot ? number.replace(/\./g, '').replace(',', '.') : number.replace(/,/g, '');
    } else if (lastComma !== -1) {
      const decimals = number.length - lastComma - 1;
      const singleComma = number.indexOf(',') === lastComma;
      number = singleComma && decimals >= 1 && decimals <= 2 ? number.replace(',', '.') : number.replace(/,/g, '');
    }
    const parsed = Number(number);
    if (Number.isFinite(parsed)) value = parsed;
  }
  return { label: text, value };
}

/** Parses GamerPower "YYYY-MM-DD HH:mm:ss" as local time so displayed dates match the source. */
export function parseDate(raw: unknown): string | null {
  const text = cleanText(raw);
  if (!text || /^(n\/?a|unknown)$/i.test(text)) return null;
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  const date = match
    ? new Date(
        Number(match[1]),
        Number(match[2]) - 1,
        Number(match[3]),
        Number(match[4]),
        Number(match[5]),
        Number(match[6] ?? 0),
      )
    : new Date(text);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Parses an ISO 8601 date (Steam, Twitch, freetokeep) and normalises it to UTC ISO. */
export function parseIsoDate(raw: unknown): string | null {
  const text = cleanText(raw);
  if (!text) return null;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function parseTitle(rawTitle: string): { title: string; hint: string | null } {
  let title = rawTitle.trim();
  let hint: string | null = null;
  const withHint = title.match(/\s*\(([^()]+)\)\s*(Key\s+)?Giveaway$/i);
  if (withHint && withHint.index !== undefined) {
    hint = withHint[1].trim();
    title = title.slice(0, withHint.index).trim();
  } else {
    title = title.replace(/\s*(Key\s+)?Giveaway$/i, '').trim();
  }
  return { title: title || rawTitle.trim(), hint };
}

const STORE_HINT =
  /^(steam|epic games(?: store)?|gog(?:\.com)?|itch\.io|alienware(?: arena)?|prime gaming|playstation(?:\s*\d)?|ps[45]|xbox(?:\s+(?:one|series(?:\s*x\|s)?))?|nintendo switch|android|ios|pc|drm-free|ea|ubisoft|battlenet|stove)$/i;

/**
 * Cleans a loot title: "Avatar Legends: Tagah Character Pack (Steam) DLC
 * Giveaway" → "Avatar Legends: Tagah Character Pack". Titles without
 * "Giveaway" (e.g. "Free Rocket League Codes") are kept as written.
 */
export function parseLootTitle(rawTitle: string): string {
  const original = rawTitle.trim();
  if (!/\bgiveaway\s*$/i.test(original)) return original;
  let title = original.replace(/\s+giveaway\s*$/i, '').trim();
  let previous = '';
  while (title && title !== previous) {
    previous = title;
    title = title
      .replace(/\s*\(([^()]+)\)\s*$/, (match, inner: string) => (STORE_HINT.test(inner.trim()) ? '' : match))
      .replace(/\s+(?:keys?|codes?|dlc)\s*$/i, '')
      .replace(/\s+steam\s*$/i, '')
      .trim();
  }
  return title || original;
}

export function parseInstructions(raw: unknown): string[] {
  return cleanText(raw)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.replace(/^\d+\s*[.)\-:]\s*/, '').trim())
    .filter((line) => Boolean(line) && !/^n\/?a$/i.test(line));
}

function comparePopularity(a: Game, b: Game): number {
  return (
    (b.popularity ?? -1) - (a.popularity ?? -1) ||
    timeValue(b.publishedAt) - timeValue(a.publishedAt) ||
    a.title.localeCompare(b.title, 'fr', { sensitivity: 'base' })
  );
}

/**
 * Gives every item a global popularity rank (1 = most popular) by merging the
 * rankings of each source: each source is sorted with its own popularity
 * metric, then sources are interleaved proportionally through percentile
 * positions. This avoids comparing clicks, live channels and players directly.
 */
export function assignPopularityRanks(items: Game[]): void {
  const groups = new Map<OfferSource, Game[]>();
  for (const item of items) {
    const group = groups.get(item.source);
    if (group) group.push(item);
    else groups.set(item.source, [item]);
  }

  const scored: { item: Game; key: number }[] = [];
  for (const group of groups.values()) {
    group.sort(comparePopularity);
    group.forEach((item, index) => {
      scored.push({ item, key: (index + 0.5) / group.length });
    });
  }

  scored.sort(
    (a, b) =>
      a.key - b.key ||
      comparePopularity(a.item, b.item) ||
      a.item.title.localeCompare(b.item.title, 'fr', { sensitivity: 'base' }),
  );
  scored.forEach(({ item }, index) => {
    item.popularityRank = index + 1;
  });
}
