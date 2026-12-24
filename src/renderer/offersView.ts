import type { Game, SeenMap } from '../shared/types';
import { normalizeText, timeValue } from './utils';

export type SectionKey = 'games' | 'loot';
export type TabKey = 'unseen' | 'seen' | 'all';
export type SortKey = 'recent' | 'ending' | 'value' | 'popular' | 'alpha';

export interface ProviderChip {
  key: string;
  name: string;
  count: number;
}

export interface OffersView {
  /** Offers whose end date has not passed. */
  activeCount: number;
  /** Active offers matching the search query. */
  searchedCount: number;
  /** Offers in the current tab, before the provider filter. */
  searchedByTabCount: number;
  tabCounts: Record<TabKey, number>;
  providerChips: ProviderChip[];
  visibleGames: Game[];
}

export interface OffersViewParams {
  games: Game[];
  seen: SeenMap;
  query: string;
  tab: TabKey;
  providerKey: string;
  sortKey: SortKey;
  now: number;
}

export function isGameActive(game: Game, now: number): boolean {
  return !game.endDate || timeValue(game.endDate) > now;
}

function sortGames(games: Game[], sortKey: SortKey): Game[] {
  const list = [...games];
  const byTitle = (a: Game, b: Game) => a.title.localeCompare(b.title, 'fr', { sensitivity: 'base' });
  const rank = (game: Game) => game.popularityRank ?? Number.MAX_SAFE_INTEGER;
  switch (sortKey) {
    case 'recent':
      list.sort(
        (a, b) =>
          timeValue(b.publishedAt) - timeValue(a.publishedAt) || rank(a) - rank(b) || b.id - a.id,
      );
      break;
    case 'ending':
      list.sort((a, b) => {
        const endA = a.endDate ? timeValue(a.endDate) : Number.POSITIVE_INFINITY;
        const endB = b.endDate ? timeValue(b.endDate) : Number.POSITIVE_INFINITY;
        return endA - endB || byTitle(a, b);
      });
      break;
    case 'value':
      list.sort((a, b) => (b.worthValue ?? -1) - (a.worthValue ?? -1) || byTitle(a, b));
      break;
    case 'popular':
      list.sort(
        (a, b) =>
          rank(a) - rank(b) || (b.popularity ?? -1) - (a.popularity ?? -1) || byTitle(a, b),
      );
      break;
    case 'alpha':
      list.sort(byTitle);
      break;
  }
  return list;
}

/**
 * Single pure selector for the whole screen: active offers, search (title,
 * game, provider, platforms), tabs, provider chips and sorting.
 */
export function deriveOffersView({ games, seen, query, tab, providerKey, sortKey, now }: OffersViewParams): OffersView {
  const seenIds = new Set(Object.keys(seen));
  const active = games.filter((game) => isGameActive(game, now));

  const needle = normalizeText(query.trim());
  const searched = needle
    ? active.filter((game) =>
        normalizeText(
          `${game.title} ${game.gameName ?? ''} ${game.provider} ${game.platforms.join(' ')}`,
        ).includes(needle),
      )
    : active;

  const isSeen = (game: Game) => seenIds.has(String(game.id));
  const inTab = (game: Game) => (tab === 'all' ? true : tab === 'seen' ? isSeen(game) : !isSeen(game));

  const tabCounts: Record<TabKey, number> = { all: 0, unseen: 0, seen: 0 };
  const chips = new Map<string, ProviderChip>();
  const tabGames: Game[] = [];

  for (const game of searched) {
    if (providerKey === 'all' || game.providerKey === providerKey) {
      tabCounts.all += 1;
      if (isSeen(game)) tabCounts.seen += 1;
      else tabCounts.unseen += 1;
    }
    if (!inTab(game)) continue;
    tabGames.push(game);
    const chip = chips.get(game.providerKey);
    if (chip) chip.count += 1;
    else chips.set(game.providerKey, { key: game.providerKey, name: game.provider, count: 1 });
  }

  // Keep the selected provider visible with a zero count so it can be unchecked.
  if (providerKey !== 'all' && !chips.has(providerKey)) {
    const sample =
      searched.find((game) => game.providerKey === providerKey) ??
      games.find((game) => game.providerKey === providerKey);
    chips.set(providerKey, { key: providerKey, name: sample?.provider ?? providerKey, count: 0 });
  }

  const providerChips = [...chips.values()].sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name, 'fr'),
  );
  const visibleGames = sortGames(
    tabGames.filter((game) => providerKey === 'all' || game.providerKey === providerKey),
    sortKey,
  );

  return {
    activeCount: active.length,
    searchedCount: searched.length,
    searchedByTabCount: tabGames.length,
    tabCounts,
    providerChips,
    visibleGames,
  };
}
