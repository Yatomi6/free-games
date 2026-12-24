/** Types shared between the Electron main process, the preload script and the renderer. */

export interface Game {
  id: number;
  title: string;
  /** Display name of the store or site that gives the game away (e.g. "Epic Games Store"). */
  provider: string;
  /** Stable key used for filters and avatar colours (e.g. "epic"). */
  providerKey: string;
  description: string;
  /** Instructions split into steps, without the leading numbers. */
  instructions: string[];
  image: string;
  /** Direct link to the free game (store page), or the GamerPower page as a fallback. */
  url: string;
  /** GamerPower page for the offer, used as a fallback and as a source link. */
  fallbackUrl: string;
  /** Raw worth string from the API, e.g. "$6.99", or null. */
  worth: string | null;
  /** Numeric worth in the original currency, used for sorting. */
  worthValue: number | null;
  /** ISO date when the offer ends, or null if unknown. */
  endDate: string | null;
  /** ISO date when the offer was published, or null. */
  publishedAt: string | null;
  /** Number of GamerPower users who clicked the offer. */
  popularity: number | null;
  platforms: string[];
}

export interface GamesPayload {
  games: Game[];
  /** ISO date of the last successful network fetch. */
  fetchedAt: string;
  source: 'network' | 'cache';
  /** True when the network failed and old cached data is shown. */
  stale: boolean;
  error: string | null;
}

/** Record of seen offers: game id (as string) → ISO date when it was checked. */
export type SeenMap = Record<string, string>;

export interface FreeGamesApi {
  getGames(force?: boolean): Promise<GamesPayload>;
  getSeen(): Promise<SeenMap>;
  setSeen(id: number, seen: boolean): Promise<SeenMap>;
  openExternal(url: string): Promise<boolean>;
}

export const IPC = {
  getGames: 'games:get',
  getSeen: 'seen:get',
  setSeen: 'seen:set',
  openExternal: 'shell:open-external',
} as const;
