import path from 'node:path';
import { app } from 'electron';
import type { Game, GamesPayload } from '../shared/types';
import { readJson, writeJson } from './store';

const API_URL = 'https://www.gamerpower.com/api/giveaways?type=game&platform=pc&sort-by=date';
const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const CACHE_TTL_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 20_000;
const LINK_TIMEOUT_MS = 8_000;
const MAX_CACHED_LINKS = 800;

interface RawGiveaway {
  id: number;
  title: string;
  worth?: string;
  thumbnail?: string;
  image?: string;
  description?: string;
  instructions?: string;
  open_giveaway_url?: string;
  published_date?: string;
  type?: string;
  platforms?: string;
  end_date?: string;
  users?: number;
  status?: string;
  gamerpower_url?: string;
}

interface ProviderDef {
  key: string;
  name: string;
  hosts: string[];
  hints: string[];
}

const PROVIDERS: ProviderDef[] = [
  { key: 'epic', name: 'Epic Games Store', hosts: ['epicgames.com', 'epicgames.dev'], hints: ['epic games store', 'epic games'] },
  { key: 'steam', name: 'Steam', hosts: ['steampowered.com', 'steamcommunity.com', 'steamgames.com'], hints: ['steam'] },
  { key: 'gog', name: 'GOG.com', hosts: ['gog.com'], hints: ['gog.com', 'gog'] },
  { key: 'itch', name: 'itch.io', hosts: ['itch.io'], hints: ['itch.io', 'itchio'] },
  { key: 'indiegala', name: 'IndieGala', hosts: ['indiegala.com'], hints: ['indiegala'] },
  { key: 'humble', name: 'Humble Bundle', hosts: ['humblebundle.com'], hints: ['humble bundle', 'humble'] },
  { key: 'prime', name: 'Prime Gaming', hosts: ['primegaming.com', 'amazon.com'], hints: ['prime gaming'] },
  { key: 'ubisoft', name: 'Ubisoft Store', hosts: ['ubisoft.com', 'ubi.com'], hints: ['ubisoft'] },
  { key: 'xbox', name: 'Microsoft Store', hosts: ['microsoft.com', 'xbox.com'], hints: ['microsoft store', 'xbox'] },
  { key: 'ea', name: 'EA', hosts: ['ea.com', 'origin.com'], hints: ['ea app', 'origin', 'electronic arts'] },
  { key: 'battlenet', name: 'Battle.net', hosts: ['battle.net', 'blizzard.com'], hints: ['battle.net', 'blizzard'] },
  { key: 'alienware', name: 'Alienware Arena', hosts: ['alienwarearena.com'], hints: ['alienware'] },
  { key: 'stove', name: 'STOVE', hosts: ['stove.io', 'onstove.com'], hints: ['stove'] },
  { key: 'fanatical', name: 'Fanatical', hosts: ['fanatical.com'], hints: ['fanatical'] },
  { key: 'gmg', name: 'Green Man Gaming', hosts: ['greenmangaming.com'], hints: ['green man gaming'] },
  { key: 'square', name: 'Square Enix', hosts: ['square-enix-games.com', 'square-enix.com'], hints: ['square enix'] },
  { key: 'other', name: 'Autre', hosts: [], hints: [] },
];

const OTHER_PROVIDER = PROVIDERS[PROVIDERS.length - 1];

function matchesHost(hostname: string, host: string): boolean {
  return hostname === host || hostname.endsWith(`.${host}`);
}

function matchByHost(url: string | null): ProviderDef | null {
  if (!url) return null;
  try {
    const host = new URL(url).hostname.toLowerCase();
    for (const provider of PROVIDERS) {
      if (provider.hosts.some((h) => matchesHost(host, h))) return provider;
    }
  } catch {
    // Not a valid URL: ignore.
  }
  return null;
}

function matchByHint(text: string): ProviderDef | null {
  const lower = text.toLowerCase();
  if (!lower.trim()) return null;
  for (const provider of PROVIDERS) {
    for (const hint of provider.hints) {
      const escaped = hint.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`).test(lower)) return provider;
    }
  }
  return null;
}

function detectProvider(
  directUrl: string | null,
  titleHint: string | null,
  platforms: string,
  fullTitle: string,
): ProviderDef {
  return (
    matchByHost(directUrl) ??
    matchByHint(titleHint ?? '') ??
    matchByHint(platforms) ??
    matchByHint(fullTitle) ??
    OTHER_PROVIDER
  );
}

function cleanText(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\r\n/g, '\n').trim() : '';
}

function parseTitle(rawTitle: string): { title: string; hint: string | null } {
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

function parseInstructions(raw: unknown): string[] {
  return cleanText(raw)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.replace(/^\d+\s*[.)\-:]\s*/, '').trim())
    .filter((line) => Boolean(line) && !/^n\/?a$/i.test(line));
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

/** Parses "YYYY-MM-DD HH:mm:ss" as local time so displayed dates match the source. */
function parseDate(raw: unknown): string | null {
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

/** open_giveaway_url → resolved direct link, or '' when no direct link could be found. */
export type LinkCache = Record<string, string>;

function linksFile(): string {
  return path.join(app.getPath('userData'), 'cache', 'links.json');
}

function pruneLinks(cache: LinkCache): LinkCache {
  const keys = Object.keys(cache);
  if (keys.length <= MAX_CACHED_LINKS) return cache;
  const kept: LinkCache = {};
  for (const key of keys.slice(keys.length - MAX_CACHED_LINKS)) kept[key] = cache[key];
  return kept;
}

export async function resolveDirectLink(openUrl: string, cache: LinkCache): Promise<string | null> {
  const cached = cache[openUrl];
  if (cached !== undefined) return cached || null;

  let current = openUrl;
  let direct: string | null = null;
  let lastStatus = 0;
  let failed = false;
  try {
    for (let hop = 0; hop < 5; hop += 1) {
      const response = await fetch(current, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
        },
        signal: AbortSignal.timeout(LINK_TIMEOUT_MS),
      });
      lastStatus = response.status;
      await response.body?.cancel().catch(() => undefined);
      if (response.status < 300 || response.status >= 400) break;
      const location = response.headers.get('location');
      if (!location) break;
      const next = new URL(location, current);
      if (next.protocol !== 'https:' && next.protocol !== 'http:') break;
      current = next.toString();
    }
    if (lastStatus === 0 || lastStatus === 429 || lastStatus >= 500) failed = true;
    const finalUrl = new URL(current);
    const onGamerPower = matchesHost(finalUrl.hostname.toLowerCase(), 'gamerpower.com');
    direct =
      current !== openUrl && !onGamerPower && (finalUrl.protocol === 'https:' || finalUrl.protocol === 'http:')
        ? current
        : null;
  } catch {
    direct = null;
    failed = true;
  }

  // Only remember definitive answers, so a transient failure is retried on the next refresh.
  if (!failed) cache[openUrl] = direct ?? '';
  return direct;
}

async function normalizeGiveaway(raw: RawGiveaway, linkCache: LinkCache, now: number): Promise<Game | null> {
  if (typeof raw.id !== 'number' || typeof raw.title !== 'string') return null;
  const endDate = parseDate(raw.end_date);
  if (endDate && new Date(endDate).getTime() <= now) return null;

  const openUrl = cleanText(raw.open_giveaway_url) || cleanText(raw.gamerpower_url);
  if (!/^https?:\/\//i.test(openUrl)) return null;
  const fallbackUrl = cleanText(raw.gamerpower_url) || openUrl;

  const directUrl = await resolveDirectLink(openUrl, linkCache);
  const { title, hint } = parseTitle(raw.title);
  const platforms = cleanText(raw.platforms)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  const provider = detectProvider(directUrl, hint, platforms.join(', '), raw.title);
  const worth = parseWorth(raw.worth);
  const rawImage = cleanText(raw.image) || cleanText(raw.thumbnail);
  const image = /^https?:\/\//i.test(rawImage) ? rawImage : '';

  return {
    id: raw.id,
    title,
    provider: provider.name,
    providerKey: provider.key,
    description: cleanText(raw.description),
    instructions: parseInstructions(raw.instructions),
    image,
    url: directUrl ?? fallbackUrl,
    worth: worth.label,
    worthValue: worth.value,
    endDate,
    publishedAt: parseDate(raw.published_date),
    popularity: typeof raw.users === 'number' ? raw.users : null,
    platforms,
  };
}

async function fetchGamesFromNetwork(): Promise<Game[]> {
  const response = await fetch(API_URL, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Le service a répondu avec le code ${response.status}.`);
  const payload: unknown = await response.json();
  if (!Array.isArray(payload)) throw new Error('Réponse inattendue du service.');

  const now = Date.now();
  const raw = (payload as RawGiveaway[]).filter(
    (item) => item && item.status === 'Active' && (item.type ?? 'Game') === 'Game',
  );

  const linkCache = await readJson<LinkCache>(linksFile(), {});
  const normalized = await Promise.all(raw.map((item) => normalizeGiveaway(item, linkCache, now)));
  await writeJson(linksFile(), pruneLinks(linkCache)).catch(() => undefined);

  return normalized
    .filter((game): game is Game => game !== null)
    .sort(
      (a, b) =>
        (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '') ||
        (b.popularity ?? 0) - (a.popularity ?? 0) ||
        b.id - a.id,
    );
}

/** Loads games from the network with a 10 minute disk cache and a stale fallback. */
export class GamesService {
  private memory: GamesPayload | null = null;
  private inflight: Promise<GamesPayload> | null = null;

  private get cacheFile(): string {
    return path.join(app.getPath('userData'), 'cache', 'games.json');
  }

  async getGames(force = false): Promise<GamesPayload> {
    const cached = await this.readCache();
    if (!force && cached && Date.now() - Date.parse(cached.fetchedAt) < CACHE_TTL_MS) {
      return { ...cached, stale: false, error: null };
    }
    if (this.inflight) return this.inflight;
    this.inflight = this.refresh(cached).finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private async readCache(): Promise<GamesPayload | null> {
    if (this.memory) return this.memory;
    const stored = await readJson<GamesPayload | null>(this.cacheFile, null);
    if (stored && Array.isArray(stored.games) && typeof stored.fetchedAt === 'string') {
      this.memory = stored;
      return stored;
    }
    return null;
  }

  private async refresh(cached: GamesPayload | null): Promise<GamesPayload> {
    try {
      const games = await fetchGamesFromNetwork();
      const fresh: GamesPayload = {
        games,
        fetchedAt: new Date().toISOString(),
        stale: false,
        error: null,
      };
      this.memory = fresh;
      await writeJson(this.cacheFile, fresh).catch(() => undefined);
      return fresh;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erreur inconnue';
      if (cached) return { ...cached, stale: true, error: message };
      throw new Error(message);
    }
  }
}
