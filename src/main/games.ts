import path from 'node:path';
import { app } from 'electron';
import type { CatalogPayload, Game, OfferCategory, OfferSource } from '../shared/types';
import {
  ID_BASE,
  USER_AGENT,
  assignPopularityRanks,
  cleanText,
  decodeEntities,
  hashedId,
  normalizeKey,
  parseDate,
  parseInstructions,
  parseIsoDate,
  parseLootTitle,
  parseTitle,
  parseWorth,
  timeValue,
  tokensEqualOrContained,
} from './offers';
import { readJson, writeJson } from './store';

const GAMERPOWER_API = 'https://www.gamerpower.com/api/giveaways';
const GAMERPOWER_GAMES_URL = `${GAMERPOWER_API}?type=game&platform=pc&sort-by=date`;
const GAMERPOWER_LOOT_URL = `${GAMERPOWER_API}?type=loot&sort-by=date`;
const FREETOKEEP_URL = 'https://freetokeep.gg/api/v1/offers?limit=200';
const STEAM_CHARTS_URL = 'https://api.steampowered.com/ISteamChartsService/GetMostPlayedGames/v1/';
const STEAM_SEARCH_URL =
  'https://store.steampowered.com/search/results/?query&start=0&count=100&maxprice=free&specials=1&infinite=1&cc=fr&l=french';
const STEAM_APPDETAILS_URL = 'https://store.steampowered.com/api/appdetails';
const TWITCH_DROPS_URL = 'https://dropsalerts.com/api/twitch/drops';
/** The anonymous dropsalerts API allows about one request per 15 minutes. */
const TWITCH_MIN_INTERVAL_MS = 15 * 60 * 1000;
const TWITCH_RETRY_MS = 5 * 60 * 1000;

const CACHE_TTL_MS = 10 * 60 * 1000;
const STEAM_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 20_000;
const LINK_TIMEOUT_MS = 8_000;
const MAX_CACHED_LINKS = 1200;
const MAX_STEAM_FREE_GAMES = 24;
const MAX_CACHED_STEAM_APPS = 400;
/** GamerPower loot without an end date is only kept when published within this delay. */
const STALE_NA_MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;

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
  { key: 'prime', name: 'Prime Gaming', hosts: ['primegaming.com', 'amazon.com', 'amazongames.com'], hints: ['prime gaming'] },
  { key: 'ubisoft', name: 'Ubisoft Store', hosts: ['ubisoft.com', 'ubi.com'], hints: ['ubisoft'] },
  { key: 'xbox', name: 'Microsoft Store', hosts: ['microsoft.com', 'xbox.com'], hints: ['microsoft store', 'xbox'] },
  { key: 'ea', name: 'EA', hosts: ['ea.com', 'origin.com'], hints: ['ea app', 'origin', 'electronic arts'] },
  { key: 'battlenet', name: 'Battle.net', hosts: ['battle.net', 'blizzard.com'], hints: ['battle.net', 'blizzard'] },
  { key: 'alienware', name: 'Alienware Arena', hosts: ['alienwarearena.com'], hints: ['alienware'] },
  { key: 'stove', name: 'STOVE', hosts: ['stove.io', 'onstove.com'], hints: ['stove'] },
  { key: 'fanatical', name: 'Fanatical', hosts: ['fanatical.com'], hints: ['fanatical'] },
  { key: 'gmg', name: 'Green Man Gaming', hosts: ['greenmangaming.com'], hints: ['green man gaming'] },
  { key: 'square', name: 'Square Enix', hosts: ['square-enix-games.com', 'square-enix.com'], hints: ['square enix'] },
  { key: 'twitch', name: 'Twitch Drops', hosts: ['twitch.tv'], hints: ['twitch drops', 'twitch'] },
  { key: 'gamerpower', name: 'GamerPower', hosts: ['gamerpower.com'], hints: [] },
  { key: 'other', name: 'Autre', hosts: [], hints: [] },
];

const OTHER_PROVIDER = PROVIDERS[PROVIDERS.length - 1];
const GAMERPOWER_PROVIDER = PROVIDERS.find((provider) => provider.key === 'gamerpower') ?? OTHER_PROVIDER;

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

async function fetchJson(url: string, timeoutMs = REQUEST_TIMEOUT_MS): Promise<unknown> {
  const response = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json, text/plain, */*' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`Le service a répondu avec le code ${response.status}.`);
  return response.json();
}

/** Hashed id inside a source range; linear probing keeps ids unique if two keys collide. */
function uniqueHashedId(base: number, key: string, used: Set<number>): number {
  let id = hashedId(base, key);
  while (used.has(id)) id += 1;
  used.add(id);
  return id;
}

/* -------------------------------------------------------------------------- */
/* GamerPower (free PC games + in-game loot)                                  */
/* -------------------------------------------------------------------------- */

function normalizeCommon(raw: RawGiveaway, now: number): {
  endDate: string | null;
  publishedAt: string | null;
  platforms: string[];
  openUrl: string;
  fallbackUrl: string;
  worth: { label: string | null; value: number | null };
  image: string;
} | null {
  const endDate = parseDate(raw.end_date);
  if (endDate && timeValue(endDate) <= now) return null;
  const openUrl = cleanText(raw.open_giveaway_url) || cleanText(raw.gamerpower_url);
  if (!/^https?:\/\//i.test(openUrl)) return null;
  const fallbackUrl = cleanText(raw.gamerpower_url) || openUrl;
  const rawImage = cleanText(raw.image) || cleanText(raw.thumbnail);
  return {
    endDate,
    publishedAt: parseDate(raw.published_date),
    platforms: cleanText(raw.platforms)
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
    openUrl,
    fallbackUrl,
    worth: parseWorth(raw.worth),
    image: /^https?:\/\//i.test(rawImage) ? rawImage : '',
  };
}

async function normalizeGiveaway(raw: RawGiveaway, linkCache: LinkCache, now: number): Promise<Game | null> {
  if (typeof raw.id !== 'number' || typeof raw.title !== 'string') return null;
  const common = normalizeCommon(raw, now);
  if (!common) return null;

  const directUrl = await resolveDirectLink(common.openUrl, linkCache);
  const { title, hint } = parseTitle(raw.title);
  const provider = detectProvider(directUrl, hint, common.platforms.join(', '), raw.title);

  return {
    id: raw.id,
    category: 'game',
    title,
    gameName: null,
    provider: provider.name,
    providerKey: provider.key,
    source: 'gamerpower',
    description: cleanText(raw.description),
    instructions: parseInstructions(raw.instructions),
    image: common.image,
    url: directUrl ?? common.fallbackUrl,
    worth: common.worth.label,
    worthValue: common.worth.value,
    endDate: common.endDate,
    publishedAt: common.publishedAt,
    popularity: typeof raw.users === 'number' ? raw.users : null,
    popularityKind: 'clicks',
    popularityRank: null,
    permanent: false,
    platforms: common.platforms,
  };
}

async function normalizeLoot(raw: RawGiveaway, linkCache: LinkCache, now: number): Promise<Game | null> {
  if (typeof raw.id !== 'number' || typeof raw.title !== 'string') return null;
  const common = normalizeCommon(raw, now);
  if (!common) return null;
  // GamerPower keeps undated giveaways "Active" forever; drop the stale ones.
  if (!common.endDate && common.publishedAt && now - timeValue(common.publishedAt) > STALE_NA_MAX_AGE_MS) {
    return null;
  }

  const directUrl = await resolveDirectLink(common.openUrl, linkCache);
  const { hint } = parseTitle(raw.title);
  let provider = detectProvider(directUrl, hint, common.platforms.join(', '), raw.title);
  if (provider.key === 'other') provider = GAMERPOWER_PROVIDER;

  return {
    id: raw.id,
    category: 'loot',
    title: parseLootTitle(raw.title),
    gameName: null,
    provider: provider.name,
    providerKey: provider.key,
    source: 'gamerpower',
    description: cleanText(raw.description),
    instructions: parseInstructions(raw.instructions),
    image: common.image,
    url: directUrl ?? common.fallbackUrl,
    worth: common.worth.label,
    worthValue: common.worth.value,
    endDate: common.endDate,
    publishedAt: common.publishedAt,
    popularity: typeof raw.users === 'number' ? raw.users : null,
    popularityKind: 'clicks',
    popularityRank: null,
    permanent: false,
    platforms: common.platforms,
  };
}

async function fetchGamerPowerGames(linkCache: LinkCache, now: number): Promise<Game[]> {
  const payload = await fetchJson(GAMERPOWER_GAMES_URL);
  if (!Array.isArray(payload)) throw new Error('Réponse inattendue du service.');
  const raw = (payload as RawGiveaway[]).filter(
    (item) => item && item.status === 'Active' && (item.type ?? 'Game') === 'Game',
  );
  const normalized = await Promise.all(raw.map((item) => normalizeGiveaway(item, linkCache, now)));
  return normalized
    .filter((game): game is Game => game !== null)
    .sort(
      (a, b) =>
        (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '') ||
        (b.popularity ?? 0) - (a.popularity ?? 0) ||
        b.id - a.id,
    );
}

async function fetchGamerPowerLoot(linkCache: LinkCache, now: number): Promise<Game[]> {
  const payload = await fetchJson(GAMERPOWER_LOOT_URL);
  if (!Array.isArray(payload)) throw new Error('Réponse inattendue du service.');
  const raw = (payload as RawGiveaway[]).filter(
    (item) => item && item.status === 'Active' && (item.type ?? 'Game') !== 'Game',
  );
  const normalized = await Promise.all(raw.map((item) => normalizeLoot(item, linkCache, now)));
  return normalized.filter((item): item is Game => item !== null);
}

/* -------------------------------------------------------------------------- */
/* freetokeep.gg (free-to-keep games: Prime Gaming, STOVE, Epic, GOG, Ubisoft) */
/* -------------------------------------------------------------------------- */

interface FreeToKeepOffer {
  id?: unknown;
  title?: unknown;
  store?: unknown;
  url?: unknown;
  imageUrl?: unknown;
  originalPrice?: unknown;
  publishedAt?: unknown;
  startsAt?: unknown;
  endsAt?: unknown;
}

const FREE_TO_KEEP_STORES: Record<string, { providerKey: string; provider: string }> = {
  steam: { providerKey: 'steam', provider: 'Steam' },
  epic_pc: { providerKey: 'epic', provider: 'Epic Games Store' },
  gog: { providerKey: 'gog', provider: 'GOG.com' },
  prime: { providerKey: 'prime', provider: 'Prime Gaming' },
  ubisoft: { providerKey: 'ubisoft', provider: 'Ubisoft Store' },
  stove: { providerKey: 'stove', provider: 'STOVE' },
};

function normalizeStorePrice(raw: unknown): { label: string | null; value: number | null } {
  const text = cleanText(raw);
  if (!text) return { label: null, value: null };
  const symbol = text
    .replace(/\bEUR\b/i, '€')
    .replace(/\bUSD\b/i, '$')
    .replace(/\bGBP\b/i, '£')
    .replace(/\s*([€$£])/, ' $1')
    .trim();
  return parseWorth(symbol);
}

async function fetchFreeToKeepGames(now: number): Promise<Game[]> {
  const payload = await fetchJson(FREETOKEEP_URL);
  const items = (payload as { items?: unknown })?.items;
  if (!Array.isArray(items)) throw new Error('Réponse inattendue de freetokeep.gg.');

  const games: Game[] = [];
  const usedIds = new Set<number>();
  for (const raw of items as FreeToKeepOffer[]) {
    const id = cleanText(raw?.id);
    const title = cleanText(raw?.title);
    const storeKey = cleanText(raw?.store);
    const store = FREE_TO_KEEP_STORES[storeKey];
    const url = cleanText(raw?.url);
    const endDate = parseIsoDate(raw?.endsAt);
    if (!id || !title || !store || !/^https:\/\//i.test(url)) continue;
    if (endDate && timeValue(endDate) <= now) continue;

    const image = cleanText(raw?.imageUrl);
    const price = normalizeStorePrice(raw?.originalPrice);
    const provider = store.provider;
    const note = storeKey === 'prime' ? 'Réservé aux abonnés Amazon Prime. ' : '';
    games.push({
      id: uniqueHashedId(ID_BASE.freeToKeep, id, usedIds),
      category: 'game',
      title,
      gameName: null,
      provider,
      providerKey: store.providerKey,
      source: 'freetokeep',
      description: `${note}Offert gratuitement sur ${provider} (offre suivie par freetokeep.gg). Une fois réclamé avant la fin de l'offre, le jeu reste dans votre bibliothèque.`,
      instructions: [
        "Cliquez sur « Voir l'offre » pour ouvrir la fiche de ce jeu sur freetokeep.gg.",
        `Suivez le lien de récupération vers ${provider} et ajoutez le jeu à votre compte avant la fin de l'offre.`,
      ],
      image: /^https:\/\//i.test(image) ? image : '',
      url,
      worth: price.label,
      worthValue: price.value,
      endDate,
      publishedAt: parseIsoDate(raw?.publishedAt) ?? parseIsoDate(raw?.startsAt),
      popularity: null,
      popularityKind: null,
      popularityRank: null,
      permanent: false,
      platforms: ['PC', provider],
    });
  }
  return games;
}

/* -------------------------------------------------------------------------- */
/* Steam (free-to-play games, 100 % off games and free DLC)                   */
/* -------------------------------------------------------------------------- */

interface SteamAppInfo {
  at: number;
  type: string;
  /** Steam "is_free" flag: free-to-play games and always-free content. */
  isFree: boolean;
  /** Free right now: free-to-play or 100 % off promotion. */
  freeNow: boolean;
  name: string;
  description: string;
  image: string;
  priceLabel: string | null;
  priceValue: number | null;
  baseGame: string | null;
  genres: string[];
}

type SteamCache = Record<string, SteamAppInfo>;

/** Steam sometimes labels software (OBS Studio…) as a game: skip utility genres. */
const STEAM_SOFTWARE_GENRES = new Set([
  'utilitaires',
  'utilities',
  'production video',
  'video production',
  'animation et modelisation',
  'animation modeling',
  'audio production',
  'edition de photos',
  'photo editing',
  'design et illustration',
  'graphic design',
  'logiciel',
  'software',
]);

function isSoftwareApp(app: SteamAppInfo): boolean {
  return app.genres.some((genre) => STEAM_SOFTWARE_GENRES.has(normalizeKey(genre)));
}

function steamCacheFile(): string {
  return path.join(app.getPath('userData'), 'cache', 'steam-apps.json');
}

function pruneSteamCache(cache: SteamCache): SteamCache {
  const keys = Object.keys(cache);
  if (keys.length <= MAX_CACHED_STEAM_APPS) return cache;
  const kept: SteamCache = {};
  for (const key of keys.slice(keys.length - MAX_CACHED_STEAM_APPS)) kept[key] = cache[key];
  return kept;
}

async function fetchSteamApp(appid: number, cache: SteamCache, force = false): Promise<SteamAppInfo | null> {
  const key = String(appid);
  const cached = cache[key];
  // Entries from an older cache format have no genres list: refresh them once.
  if (!force && cached && Array.isArray(cached.genres) && Date.now() - cached.at < STEAM_CACHE_TTL_MS) {
    return cached;
  }

  try {
    const payload = await fetchJson(`${STEAM_APPDETAILS_URL}?appids=${appid}&cc=fr&l=french`, 15_000);
    const entry = (payload as Record<string, { success?: boolean; data?: Record<string, unknown> }> | null)?.[key];
    const data = entry?.success ? entry.data : undefined;
    if (!data || typeof data !== 'object') return null;

    const price = (data.price_overview ?? null) as {
      initial_formatted?: unknown;
      final?: unknown;
      discount_percent?: unknown;
    } | null;
    const fullgame = data.fullgame as { name?: unknown } | undefined;
    const genres = Array.isArray(data.genres)
      ? (data.genres as { description?: unknown }[]).map((genre) => cleanText(genre?.description)).filter(Boolean)
      : [];
    const isFree = data.is_free === true;
    const freeNow = isFree || price?.final === 0 || price?.discount_percent === 100;
    const rawPrice = cleanText(price?.initial_formatted);
    const priceLabel = rawPrice && !/^gratuit$/i.test(rawPrice) ? rawPrice.replace(/€/, ' €').trim() : null;
    const worth = priceLabel ? parseWorth(priceLabel) : { label: null, value: null };
    const rawImage = cleanText(data.header_image) || cleanText(data.capsule_image);

    const info: SteamAppInfo = {
      at: Date.now(),
      type: cleanText(data.type) || 'unknown',
      isFree,
      freeNow,
      name: decodeEntities(cleanText(data.name)) || `App Steam ${appid}`,
      description: decodeEntities(cleanText(data.short_description)),
      image: /^https?:\/\//i.test(rawImage) ? rawImage : '',
      priceLabel: worth.label,
      priceValue: worth.value,
      baseGame: fullgame?.name ? decodeEntities(cleanText(fullgame.name)) : null,
      genres,
    };
    cache[key] = info;
    return info;
  } catch {
    return null;
  }
}

async function fetchSteamFreeGames(cache: SteamCache): Promise<Game[]> {
  const payload = await fetchJson(STEAM_CHARTS_URL);
  const ranks = (payload as { response?: { ranks?: { rank?: unknown; appid?: unknown; peak_in_game?: unknown }[] } })
    ?.response?.ranks;
  if (!Array.isArray(ranks)) throw new Error('Réponse inattendue de Steam.');
  const valid = ranks.filter(
    (rank): rank is { rank?: unknown; appid: number; peak_in_game?: unknown } =>
      typeof rank?.appid === 'number' && Number.isInteger(rank.appid) && rank.appid > 0,
  );

  const found: Game[] = [];
  for (let index = 0; index < valid.length && found.length < MAX_STEAM_FREE_GAMES; index += 4) {
    const batch = valid.slice(index, index + 4);
    const apps = await Promise.all(batch.map((rank) => fetchSteamApp(rank.appid, cache)));
    for (let offset = 0; offset < batch.length && found.length < MAX_STEAM_FREE_GAMES; offset += 1) {
      const app = apps[offset];
      const rank = batch[offset];
      if (!app || !app.isFree || app.type !== 'game' || isSoftwareApp(app)) continue;
      found.push({
        id: ID_BASE.steam + rank.appid,
        category: 'game',
        title: app.name,
        gameName: null,
        provider: 'Steam',
        providerKey: 'steam',
        source: 'steam',
        description: app.description,
        instructions: ["Ouvrir la page Steam du jeu et cliquer sur « Jouer » pour l'installer gratuitement."],
        image: app.image,
        url: `https://store.steampowered.com/app/${rank.appid}/`,
        worth: null,
        worthValue: null,
        endDate: null,
        publishedAt: null,
        popularity: typeof rank.peak_in_game === 'number' ? rank.peak_in_game : null,
        popularityKind: 'players',
        popularityRank: null,
        permanent: true,
        platforms: ['PC', 'Steam'],
      });
    }
  }
  return found;
}

async function fetchSteamSpecials(cache: SteamCache): Promise<{ games: Game[]; dlc: Game[] }> {
  const payload = await fetchJson(STEAM_SEARCH_URL);
  const html = (payload as { results_html?: unknown })?.results_html;
  if (typeof html !== 'string') throw new Error('Réponse inattendue de Steam.');

  const appids: number[] = [];
  for (const match of html.matchAll(/store\.steampowered\.com\/app\/(\d+)/g)) {
    const appid = Number(match[1]);
    if (Number.isInteger(appid) && appid > 0 && !appids.includes(appid)) appids.push(appid);
    if (appids.length >= 100) break;
  }
  const apps = await Promise.all(
    appids.map((appid) => {
      const cached = cache[String(appid)];
      // A paid app can become 100 % off at any time: never trust a cached "not free" answer.
      return fetchSteamApp(appid, cache, cached !== undefined && !cached.freeNow);
    }),
  );

  const games: Game[] = [];
  const dlc: Game[] = [];
  appids.forEach((appid, index) => {
    const app = apps[index];
    // Promotional 100 % off content only: skip always-free items without an original price.
    if (!app || !app.freeNow || !app.priceLabel || app.priceValue === null || app.priceValue <= 0) return;
    const base = {
      id: ID_BASE.steam + appid,
      provider: 'Steam',
      providerKey: 'steam',
      source: 'steam' as const,
      description: app.description,
      image: app.image,
      url: `https://store.steampowered.com/app/${appid}/`,
      worth: app.priceLabel,
      worthValue: app.priceValue,
      endDate: null,
      publishedAt: null,
      popularity: null,
      popularityKind: null,
      popularityRank: null,
      platforms: ['PC', 'Steam'],
    };
    if (app.type === 'dlc') {
      dlc.push({
        ...base,
        category: 'loot',
        title: app.name,
        gameName: app.baseGame,
        instructions: [
          "Ouvrir la page Steam du contenu et cliquer sur « Ajouter au compte » (ou « Jouer » si le jeu de base est déjà installé).",
        ],
        permanent: false,
      });
    } else if (app.type === 'game' && !isSoftwareApp(app)) {
      games.push({
        ...base,
        category: 'game',
        title: app.name,
        gameName: null,
        instructions: ["Ouvrir la page Steam du jeu et cliquer sur « Ajouter au compte » pour le conserver gratuitement."],
        permanent: false,
      });
    }
  });
  return { games, dlc };
}

/* -------------------------------------------------------------------------- */
/* Twitch Drops (dropsalerts.com): temporary in-game rewards across games     */
/* -------------------------------------------------------------------------- */

interface TwitchDropRaw {
  name?: unknown;
  requiredMinutesWatched?: unknown;
  requiredSubs?: unknown;
  benefitEdges?: unknown;
}

interface TwitchCampaignRaw {
  id?: unknown;
  name?: unknown;
  startAt?: unknown;
  endAt?: unknown;
  firstSeenAt?: unknown;
  imageURL?: unknown;
  webUrl?: unknown;
  game?: { displayName?: unknown } | null;
  timeBasedDrops?: unknown;
  eventBasedDrops?: unknown;
  liveChannels?: unknown;
}

interface TwitchGameRaw {
  gameDisplayName?: unknown;
  rewards?: unknown;
}

const twitchDateFormat = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });

function formatFrDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : twitchDateFormat.format(date);
}

function formatWatchTime(drop: TwitchDropRaw): string {
  const minutes = typeof drop.requiredMinutesWatched === 'number' ? drop.requiredMinutesWatched : 0;
  const subs = typeof drop.requiredSubs === 'number' ? drop.requiredSubs : 0;
  if (subs > 0) return 'abonnement requis';
  if (minutes >= 60) {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return rest > 0 ? `${hours} h ${rest} min` : `${hours} h`;
  }
  return minutes > 0 ? `${minutes} min` : '';
}

function twitchRewards(campaign: TwitchCampaignRaw): { names: string[]; image: string } {
  const drops = [
    ...(Array.isArray(campaign.timeBasedDrops) ? campaign.timeBasedDrops : []),
    ...(Array.isArray(campaign.eventBasedDrops) ? campaign.eventBasedDrops : []),
  ] as TwitchDropRaw[];
  const names: string[] = [];
  let image = '';
  for (const drop of drops) {
    if (!drop || typeof drop !== 'object') continue;
    const edges = Array.isArray(drop.benefitEdges) ? drop.benefitEdges : [];
    const benefit =
      edges.length > 0 && edges[0] && typeof edges[0] === 'object'
        ? ((edges[0] as { benefit?: { name?: unknown; imageAssetURL?: unknown } }).benefit ?? null)
        : null;
    const rewardName = decodeEntities(cleanText(benefit?.name) || cleanText(drop.name));
    const asset = cleanText(benefit?.imageAssetURL);
    if (!image && /^https?:\/\//i.test(asset)) image = asset;
    if (!rewardName || /^drop$/i.test(rewardName)) continue;
    const requirement = formatWatchTime(drop);
    const label = requirement ? `${rewardName} (${requirement})` : rewardName;
    if (!names.includes(label)) names.push(label);
  }
  return { names, image };
}

interface TwitchCache {
  at: number;
  resetAt: number;
  blockedUntil: number;
  items: Game[];
}

function twitchCacheFile(): string {
  return path.join(app.getPath('userData'), 'cache', 'twitch.json');
}

async function readTwitchCache(): Promise<TwitchCache> {
  const stored = await readJson<Partial<TwitchCache> | null>(twitchCacheFile(), null);
  if (stored && typeof stored === 'object' && Array.isArray(stored.items)) {
    return {
      at: typeof stored.at === 'number' ? stored.at : 0,
      resetAt: typeof stored.resetAt === 'number' ? stored.resetAt : 0,
      blockedUntil: typeof stored.blockedUntil === 'number' ? stored.blockedUntil : 0,
      items: stored.items,
    };
  }
  return { at: 0, resetAt: 0, blockedUntil: 0, items: [] };
}

async function fetchTwitchDrops(now: number, cache: TwitchCache): Promise<Game[]> {
  // Respect the anonymous API rate limit: reuse cached campaigns between requests.
  const nextAllowed = cache.resetAt > cache.at ? cache.resetAt : cache.at + TWITCH_MIN_INTERVAL_MS;
  if (cache.blockedUntil > now) {
    if (cache.items.length > 0) return cache.items;
    throw new Error('Twitch Drops : limite de requêtes atteinte.');
  }
  if (cache.items.length > 0 && now < nextAllowed) return cache.items;

  const response = await fetch(TWITCH_DROPS_URL, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(30_000),
  });
  if (response.status === 429) {
    cache.blockedUntil = Math.max(cache.resetAt, now + TWITCH_RETRY_MS);
    if (cache.items.length > 0) return cache.items;
    throw new Error('Twitch Drops : limite de requêtes atteinte.');
  }
  if (!response.ok) throw new Error(`Le service a répondu avec le code ${response.status}.`);
  const payload: unknown = await response.json();
  const gamesRaw = (payload as { games?: unknown })?.games;
  if (!Array.isArray(gamesRaw)) throw new Error('Réponse inattendue de dropsalerts.');

  const items: Game[] = [];
  const usedIds = new Set<number>();
  for (const rawGame of gamesRaw as TwitchGameRaw[]) {
    const gameName = decodeEntities(cleanText(rawGame?.gameDisplayName));
    const campaigns = Array.isArray(rawGame?.rewards) ? (rawGame.rewards as TwitchCampaignRaw[]) : [];
    for (const campaign of campaigns) {
      if (!campaign || typeof campaign !== 'object') continue;
      const endDate = parseIsoDate(campaign.endAt);
      if (!endDate || timeValue(endDate) <= now) continue;
      const startDate = parseIsoDate(campaign.startAt) ?? parseIsoDate(campaign.firstSeenAt);
      const campaignGame = decodeEntities(cleanText(campaign.game?.displayName)) || gameName;
      const title = decodeEntities(cleanText(campaign.name)) || `${campaignGame} Drops`;
      const campaignId = cleanText(campaign.id) || `${campaignGame}|${title}|${startDate ?? ''}|${endDate}`;
      const rewards = twitchRewards(campaign);
      const upcoming = startDate !== null && timeValue(startDate) > now;
      const rewardList = rewards.names.slice(0, 8).join(', ') + (rewards.names.length > 8 ? ', …' : '');
      const target = campaignGame ? ` de ${campaignGame}` : '';
      const description = `${upcoming ? `Campagne à venir, début le ${formatFrDate(startDate)}. ` : ''}Regardez des streams Twitch${target} pour débloquer : ${rewardList || 'des récompenses en jeu'}.`;
      const campaignImage = cleanText(campaign.imageURL);
      const image = [campaignImage, rewards.image].find((value) => /^https?:\/\//i.test(value)) ?? '';
      const webUrl = cleanText(campaign.webUrl);
      const url = /^https:\/\//i.test(webUrl) ? webUrl : 'https://www.twitch.tv/drops/campaigns';

      items.push({
        id: uniqueHashedId(ID_BASE.twitch, campaignId, usedIds),
        category: 'loot',
        title,
        gameName: campaignGame || null,
        provider: 'Twitch Drops',
        providerKey: 'twitch',
        source: 'twitch',
        description,
        instructions: [
          `Associez votre compte Twitch au jeu${campaignGame ? ` ${campaignGame}` : ''} (bouton « Associer » sur la page Twitch Drops ou sur le site du jeu).`,
          `Regardez une chaîne Twitch participant aux Drops${campaignGame ? ` qui diffuse ${campaignGame}` : ''}.`,
          "Réclamez la récompense dans votre inventaire Twitch avant la fin de la campagne.",
        ],
        image,
        url,
        worth: null,
        worthValue: null,
        endDate,
        publishedAt: startDate,
        popularity: Array.isArray(campaign.liveChannels) ? campaign.liveChannels.length : null,
        popularityKind: 'channels',
        popularityRank: null,
        permanent: false,
        platforms: [],
      });
    }
  }
  cache.at = now;
  const resetIso = parseIsoDate((payload as { rateLimit?: { resetAt?: unknown } })?.rateLimit?.resetAt);
  cache.resetAt = resetIso ? Date.parse(resetIso) : now + TWITCH_MIN_INTERVAL_MS;
  cache.blockedUntil = 0;
  cache.items = items;
  return items;
}

/* -------------------------------------------------------------------------- */
/* Assembly: dedupe, ranking, cache                                           */
/* -------------------------------------------------------------------------- */

function dedupeGames(items: Game[]): Game[] {
  const seenTitles = new Set<string>();
  const result: Game[] = [];
  for (const item of items) {
    const key = normalizeKey(item.title);
    if (key) {
      if (seenTitles.has(key)) continue;
      seenTitles.add(key);
    }
    result.push(item);
  }
  return result;
}

function dedupeLoot(items: Game[], steamDlc: Game[]): Game[] {
  const result = [...items];
  for (const item of steamDlc) {
    const key = normalizeKey(item.title);
    const duplicate = result.some(
      (existing) =>
        normalizeKey(existing.title) === key || tokensEqualOrContained(existing.title, item.title),
    );
    if (!duplicate) result.push(item);
  }
  return result;
}

async function fetchCatalogFromNetwork(
  cached: CatalogPayload | null,
): Promise<{ games: Game[]; loot: Game[]; warning: string | null }> {
  const now = Date.now();
  const linkCache = await readJson<LinkCache>(linksFile(), {});
  const steamCache = await readJson<SteamCache>(steamCacheFile(), {});
  const twitchCache = await readTwitchCache();

  const [gpGamesResult, freeToKeepResult, steamGamesResult, gpLootResult, twitchResult, steamSpecialsResult] =
    await Promise.allSettled([
      fetchGamerPowerGames(linkCache, now),
      fetchFreeToKeepGames(now),
      fetchSteamFreeGames(steamCache),
      fetchGamerPowerLoot(linkCache, now),
      fetchTwitchDrops(now, twitchCache),
      fetchSteamSpecials(steamCache),
    ]);

  await Promise.all([
    writeJson(linksFile(), pruneLinks(linkCache)).catch(() => undefined),
    writeJson(steamCacheFile(), pruneSteamCache(steamCache)).catch(() => undefined),
    writeJson(twitchCacheFile(), twitchCache).catch(() => undefined),
  ]);

  // GamerPower stays the core source: when it fails, keep the previous cached catalog.
  if (gpGamesResult.status === 'rejected') throw gpGamesResult.reason;

  const failures: string[] = [];
  const previousGames = (source: OfferSource) => (cached ? cached.games.filter((item) => item.source === source) : []);
  const previousLoot = (source: OfferSource) => (cached ? cached.loot.filter((item) => item.source === source) : []);
  const keepPrevious = (source: OfferSource, category: OfferCategory, label: string): Game[] => {
    failures.push(label);
    return category === 'game' ? previousGames(source) : previousLoot(source);
  };

  const gpGames = gpGamesResult.value;
  const freeToKeepGames =
    freeToKeepResult.status === 'fulfilled'
      ? freeToKeepResult.value
      : keepPrevious('freetokeep', 'game', 'freetokeep.gg');
  const gpLoot =
    gpLootResult.status === 'fulfilled'
      ? gpLootResult.value
      : keepPrevious('gamerpower', 'loot', 'GamerPower (bonus)');
  const twitchLoot =
    twitchResult.status === 'fulfilled' ? twitchResult.value : keepPrevious('twitch', 'loot', 'Twitch Drops');

  let steamFreeGames: Game[];
  if (steamGamesResult.status === 'fulfilled') {
    steamFreeGames = steamGamesResult.value;
  } else {
    failures.push('Steam (gratuits)');
    steamFreeGames = previousGames('steam').filter((item) => item.permanent);
  }
  let steamPromoGames: Game[];
  let steamDlc: Game[];
  if (steamSpecialsResult.status === 'fulfilled') {
    steamPromoGames = steamSpecialsResult.value.games;
    steamDlc = steamSpecialsResult.value.dlc;
  } else {
    failures.push('Steam (promotions)');
    steamPromoGames = previousGames('steam').filter((item) => !item.permanent);
    steamDlc = previousLoot('steam');
  }

  const games = dedupeGames([...gpGames, ...freeToKeepGames, ...steamPromoGames, ...steamFreeGames]);
  const loot = dedupeLoot([...gpLoot, ...twitchLoot], steamDlc);
  assignPopularityRanks(games);
  assignPopularityRanks(loot);
  const warning = failures.length
    ? `Certaines sources n'ont pas répondu (${failures.join(', ')}). Leurs dernières offres connues sont affichées.`
    : null;
  return { games, loot, warning };
}

/** Loads the catalog from the network with a 10 minute disk cache and a stale fallback. */
export class GamesService {
  private memory: CatalogPayload | null = null;
  private inflight: Promise<CatalogPayload> | null = null;

  private get cacheFile(): string {
    return path.join(app.getPath('userData'), 'cache', 'catalog.json');
  }

  async getCatalog(force = false): Promise<CatalogPayload> {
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

  private async readCache(): Promise<CatalogPayload | null> {
    if (this.memory) return this.memory;
    const stored = await readJson<CatalogPayload | null>(this.cacheFile, null);
    if (
      stored &&
      Array.isArray(stored.games) &&
      Array.isArray(stored.loot) &&
      typeof stored.fetchedAt === 'string'
    ) {
      this.memory = stored;
      return stored;
    }
    return null;
  }

  private async refresh(cached: CatalogPayload | null): Promise<CatalogPayload> {
    try {
      const { games, loot, warning } = await fetchCatalogFromNetwork(cached);
      const fresh: CatalogPayload = {
        games,
        loot,
        fetchedAt: new Date().toISOString(),
        stale: false,
        error: warning,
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
