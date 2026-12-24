/** Types shared between the Electron main process, the preload script and the renderer. */

export type OfferCategory = 'game' | 'loot';
export type OfferSource = 'gamerpower' | 'freetokeep' | 'steam' | 'twitch';
export type PopularityKind = 'clicks' | 'channels' | 'players';

export interface Game {
  id: number;
  /** "game" for free games, "loot" for temporary in-game bonuses (skins, emotes, DLC, codes…). */
  category: OfferCategory;
  title: string;
  /** Name of the game concerned by a loot bonus (e.g. "World of Tanks"), or null. */
  gameName: string | null;
  /** Display name of the store or site that gives the item away (e.g. "Epic Games Store"). */
  provider: string;
  /** Stable key used for filters and avatar colours (e.g. "epic"). */
  providerKey: string;
  /** Where the offer comes from, used for attribution and popularity ranking. */
  source: OfferSource;
  description: string;
  /** Instructions split into steps, without the leading numbers. */
  instructions: string[];
  image: string;
  /** Link to claim the offer (store page, campaign page or tracker page). */
  url: string;
  /** Raw worth string from the source, e.g. "$6.99", or null. */
  worth: string | null;
  /** Numeric worth in the original currency, used for sorting. */
  worthValue: number | null;
  /** ISO date when the offer ends, or null if unknown. */
  endDate: string | null;
  /** ISO date when the offer was published, or null. */
  publishedAt: string | null;
  /** Popularity value from the source (clicks, live channels or players), or null. */
  popularity: number | null;
  popularityKind: PopularityKind | null;
  /** Rank in the cross-source popularity ordering (1 = most popular), or null. */
  popularityRank: number | null;
  /** True for games that are free permanently (Steam free-to-play). */
  permanent: boolean;
  platforms: string[];
}

export interface CatalogPayload {
  games: Game[];
  loot: Game[];
  /** ISO date of the last successful network fetch. */
  fetchedAt: string;
  /** True when the network failed and old cached data is shown. */
  stale: boolean;
  error: string | null;
}

/** Record of seen offers: game id (as string) → ISO date when it was checked. */
export type SeenMap = Record<string, string>;

export interface FreeGamesApi {
  getCatalog(force?: boolean): Promise<CatalogPayload>;
  getSeen(): Promise<SeenMap>;
  setSeen(id: number, seen: boolean): Promise<SeenMap>;
  openExternal(url: string): Promise<boolean>;
}

export const IPC = {
  getCatalog: 'catalog:get',
  getSeen: 'seen:get',
  setSeen: 'seen:set',
  openExternal: 'shell:open-external',
} as const;
