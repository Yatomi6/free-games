import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Game, GamesPayload, SeenMap } from '../shared/types';
import { EmptyState, ErrorBanner, SkeletonCard, Snackbar, type SnackbarState } from './components/Feedback';
import { GameCard } from './components/GameCard';
import { GameDialog } from './components/GameDialog';
import {
  CheckCircleIcon,
  ChevronDownIcon,
  CloseIcon,
  DarkModeIcon,
  ErrorIcon,
  GiftIcon,
  InboxIcon,
  LightModeIcon,
  RefreshIcon,
  SearchIcon,
} from './components/Icons';
import { Logo } from './components/Logo';
import { ProviderAvatar } from './components/ProviderAvatar';
import { formatUpdatedAt, normalizeText, timeValue } from './utils';

const AUTO_REFRESH_MS = 15 * 60 * 1000;
const THEME_STORAGE_KEY = 'free-games-theme';
const GAMERPOWER_URL = 'https://www.gamerpower.com';
const LOAD_ERROR = 'Impossible de récupérer les offres. Vérifiez votre connexion internet, puis réessayez.';

type TabKey = 'unseen' | 'seen' | 'all';
type SortKey = 'recent' | 'ending' | 'value' | 'popular' | 'alpha';
type Theme = 'light' | 'dark';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'unseen', label: 'À découvrir' },
  { key: 'seen', label: 'Déjà vues' },
  { key: 'all', label: 'Toutes' },
];

const SORTS: { key: SortKey; label: string }[] = [
  { key: 'recent', label: 'Plus récentes' },
  { key: 'ending', label: 'Fin imminente' },
  { key: 'value', label: 'Meilleure valeur' },
  { key: 'popular', label: 'Plus populaires' },
  { key: 'alpha', label: 'Ordre alphabétique' },
];

function sortGames(games: Game[], sortKey: SortKey): Game[] {
  const list = [...games];
  const byTitle = (a: Game, b: Game) => a.title.localeCompare(b.title, 'fr', { sensitivity: 'base' });
  switch (sortKey) {
    case 'recent':
      list.sort((a, b) => timeValue(b.publishedAt) - timeValue(a.publishedAt) || b.id - a.id);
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
      list.sort((a, b) => (b.popularity ?? -1) - (a.popularity ?? -1) || byTitle(a, b));
      break;
    case 'alpha':
      list.sort(byTitle);
      break;
  }
  return list;
}

export function App() {
  const [payload, setPayload] = useState<GamesPayload | null>(null);
  const [seen, setSeen] = useState<SeenMap>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<TabKey>('unseen');
  const [providerKey, setProviderKey] = useState('all');
  const [sortKey, setSortKey] = useState<SortKey>('recent');
  const [selected, setSelected] = useState<Game | null>(null);
  const [snackbar, setSnackbar] = useState<SnackbarState | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [theme, setTheme] = useState<Theme>(() =>
    document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
  );
  const searchRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);

  const dismissSnackbar = useCallback(() => setSnackbar(null), []);

  // Initial load: games (cache or network) and the checked offers.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [gamesPayload, seenMap] = await Promise.all([
          window.freeGames.getGames(false),
          window.freeGames.getSeen(),
        ]);
        if (cancelled) return;
        setPayload(gamesPayload);
        setSeen(seenMap);
      } catch {
        if (!cancelled) setLoadError(LOAD_ERROR);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Refresh the countdowns every 30 seconds.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Storage can be unavailable; the theme still applies for this session.
    }
  }, [theme]);

  const loadAll = useCallback(async (force: boolean, showProgress: boolean) => {
    if (busyRef.current) return;
    busyRef.current = true;
    if (showProgress) setRefreshing(true);
    try {
      const fresh = await window.freeGames.getGames(force);
      setPayload(fresh);
      setLoadError(null);
      setNow(Date.now());
    } catch {
      setLoadError(LOAD_ERROR);
    } finally {
      busyRef.current = false;
      setRefreshing(false);
    }
  }, []);

  const manualRefresh = useCallback(() => {
    void loadAll(true, true);
  }, [loadAll]);

  // Automatic refresh every 15 minutes.
  useEffect(() => {
    const timer = window.setInterval(() => {
      void loadAll(true, false);
    }, AUTO_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [loadAll]);

  // Ctrl+K focuses the search field, F5 refreshes the offers.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      } else if (event.key === 'F5') {
        event.preventDefault();
        manualRefresh();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [manualRefresh]);

  const commitSeen = useCallback(async (id: number, value: boolean) => {
    try {
      const actual = await window.freeGames.setSeen(id, value);
      setSeen(actual);
    } catch {
      const actual = await window.freeGames.getSeen().catch(() => null);
      if (actual) setSeen(actual);
      setSnackbar({ key: Date.now(), message: "Impossible d'enregistrer ce changement." });
    }
  }, []);

  const toggleSeen = useCallback(
    (game: Game, next: boolean, silent = false) => {
      const id = String(game.id);
      setSeen((previous) => {
        const copy = { ...previous };
        if (next) copy[id] = new Date().toISOString();
        else delete copy[id];
        return copy;
      });
      void commitSeen(game.id, next);
      if (silent) return;
      setSnackbar({
        key: Date.now(),
        message: next
          ? `« ${game.title} » marqué comme vu`
          : `« ${game.title} » remis dans les offres à découvrir`,
        actionLabel: 'Annuler',
        onAction: () => {
          setSeen((previous) => {
            const copy = { ...previous };
            if (!next) copy[id] = new Date().toISOString();
            else delete copy[id];
            return copy;
          });
          void commitSeen(game.id, !next);
        },
      });
    },
    [commitSeen],
  );

  const openLink = useCallback((game: Game) => {
    void window.freeGames.openExternal(game.url).catch(() => undefined);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((previous) => (previous === 'dark' ? 'light' : 'dark'));
  }, []);

  const allGames = useMemo(() => payload?.games ?? [], [payload]);
  const seenIds = useMemo(() => new Set(Object.keys(seen)), [seen]);
  const isSeen = useCallback((game: Game) => seenIds.has(String(game.id)), [seenIds]);

  const activeGames = useMemo(
    () => allGames.filter((game) => !game.endDate || timeValue(game.endDate) > now),
    [allGames, now],
  );

  // Forget a provider filter when its last offer disappears.
  useEffect(() => {
    if (providerKey !== 'all' && payload && !activeGames.some((game) => game.providerKey === providerKey)) {
      setProviderKey('all');
    }
  }, [providerKey, payload, activeGames]);

  const searched = useMemo(() => {
    const needle = normalizeText(query.trim());
    if (!needle) return activeGames;
    return activeGames.filter((game) =>
      normalizeText(`${game.title} ${game.provider} ${game.description} ${game.platforms.join(' ')}`).includes(needle),
    );
  }, [activeGames, query]);

  const searchedByTab = useMemo(
    () =>
      searched.filter((game) => {
        if (tab === 'all') return true;
        return tab === 'seen' ? isSeen(game) : !isSeen(game);
      }),
    [searched, tab, isSeen],
  );

  const counts = useMemo(() => {
    const byProvider = searched.filter((game) => providerKey === 'all' || game.providerKey === providerKey);
    let unseenCount = 0;
    let seenCount = 0;
    for (const game of byProvider) {
      if (isSeen(game)) seenCount += 1;
      else unseenCount += 1;
    }
    return { all: byProvider.length, unseen: unseenCount, seen: seenCount };
  }, [searched, providerKey, isSeen]);

  const providerChips = useMemo(() => {
    const map = new Map<string, { key: string; name: string; count: number }>();
    for (const game of searchedByTab) {
      const entry = map.get(game.providerKey);
      if (entry) entry.count += 1;
      else map.set(game.providerKey, { key: game.providerKey, name: game.provider, count: 1 });
    }
    if (providerKey !== 'all' && !map.has(providerKey)) {
      const sample =
        searched.find((game) => game.providerKey === providerKey) ??
        allGames.find((game) => game.providerKey === providerKey);
      map.set(providerKey, { key: providerKey, name: sample?.provider ?? providerKey, count: 0 });
    }
    return [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'fr'));
  }, [searchedByTab, providerKey, searched, allGames]);

  const visibleGames = useMemo(() => {
    const filtered = searchedByTab.filter((game) => providerKey === 'all' || game.providerKey === providerKey);
    return sortGames(filtered, sortKey);
  }, [searchedByTab, providerKey, sortKey]);

  const resetFilters = useCallback(() => {
    setQuery('');
    setProviderKey('all');
    setTab('unseen');
  }, []);

  const errorMessage =
    loadError ??
    (payload?.stale ? 'Impossible d’actualiser les offres. Les dernières données enregistrées sont affichées.' : null);

  const subtitle =
    loading && !payload
      ? 'Chargement des offres…'
      : payload
        ? `${activeGames.length} ${activeGames.length > 1 ? 'jeux PC offerts' : 'jeu PC offert'} en ce moment · ${
            payload.stale ? 'dernière mise à jour' : 'mis à jour'
          } ${formatUpdatedAt(payload.fetchedAt, now)}`
        : 'Les jeux PC gratuits à récupérer en ce moment.';

  function renderEmpty() {
    if (activeGames.length === 0) {
      return (
        <EmptyState
          icon={<GiftIcon size={40} />}
          title="Aucune offre en ce moment"
          text="Aucun jeu PC n'est offert gratuitement pour le moment. Revenez un peu plus tard ou actualisez les offres."
          actionLabel="Actualiser"
          onAction={manualRefresh}
          busy={refreshing}
        />
      );
    }
    if (searched.length === 0) {
      return (
        <EmptyState
          icon={<SearchIcon size={38} />}
          title="Aucun résultat"
          text={`Aucun jeu ne correspond à « ${query.trim()} ». Essayez un autre titre ou un nom de fournisseur.`}
          actionLabel="Effacer la recherche"
          onAction={() => setQuery('')}
        />
      );
    }
    if (searchedByTab.length === 0) {
      if (tab === 'seen') {
        return (
          <EmptyState
            icon={<CheckCircleIcon size={40} />}
            title="Aucune offre déjà vue"
            text="Cochez « Déjà vue » sur une offre pour la retrouver ici plus tard."
            actionLabel="Voir les offres à découvrir"
            onAction={() => setTab('unseen')}
          />
        );
      }
      if (providerKey !== 'all') {
        return (
          <EmptyState
            icon={<CheckCircleIcon size={40} />}
            title="Tout est à jour pour ce fournisseur"
            text="Vous avez déjà vu toutes ses offres. Essayez un autre fournisseur ou affichez toutes les offres."
            actionLabel="Afficher toutes les offres"
            onAction={() => setTab('all')}
          />
        );
      }
      return (
        <EmptyState
          icon={<CheckCircleIcon size={40} />}
          title="Tout est à jour !"
          text="Vous avez déjà vu toutes les offres disponibles. Les nouvelles offres apparaîtront ici dès leur publication."
          actionLabel="Afficher toutes les offres"
          onAction={() => setTab('all')}
        />
      );
    }
    return (
      <EmptyState
        icon={<InboxIcon size={40} />}
        title="Aucune offre ici"
        text="Aucune offre ne correspond aux filtres sélectionnés."
        actionLabel="Réinitialiser les filtres"
        onAction={resetFilters}
      />
    );
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <Logo size={36} />
          <span className="brand-name">Jeux Gratuits</span>
        </div>

        <div className="search">
          <SearchIcon size={20} className="search-icon" />
          <input
            ref={searchRef}
            type="text"
            className="search-input"
            placeholder="Rechercher un jeu, un fournisseur…"
            aria-label="Rechercher un jeu ou un fournisseur"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            spellCheck={false}
            autoComplete="off"
          />
          {query && (
            <button
              type="button"
              className="icon-btn search-clear"
              onClick={() => {
                setQuery('');
                searchRef.current?.focus();
              }}
              aria-label="Effacer la recherche"
              title="Effacer la recherche"
            >
              <CloseIcon size={18} />
            </button>
          )}
        </div>

        <div className="topbar-actions">
          <button
            type="button"
            className="btn btn-tonal"
            onClick={manualRefresh}
            disabled={refreshing || (loading && !payload)}
            title="Actualiser les offres (F5)"
          >
            <RefreshIcon size={19} className={refreshing ? 'spin' : undefined} />
            <span className="btn-label">Actualiser</span>
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Passer en thème clair' : 'Passer en thème sombre'}
            title={theme === 'dark' ? 'Thème clair' : 'Thème sombre'}
          >
            {theme === 'dark' ? <LightModeIcon size={22} /> : <DarkModeIcon size={22} />}
          </button>
        </div>
      </header>

      {refreshing && (
        <div className="progress" role="progressbar" aria-label="Actualisation des offres">
          <span />
        </div>
      )}

      <main className="page">
        <div className="page-head">
          <div>
            <h1>Jeux gratuits du moment</h1>
            <p className="page-sub">{subtitle}</p>
          </div>
        </div>

        {errorMessage && <ErrorBanner message={errorMessage} onRetry={manualRefresh} retrying={refreshing} />}

        {!payload && loading ? (
          <div className="grid" aria-busy="true" aria-label="Chargement des offres">
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <SkeletonCard key={index} />
            ))}
          </div>
        ) : !payload ? (
          <EmptyState
            icon={<ErrorIcon size={40} />}
            title="Impossible de charger les offres"
            text={loadError ?? 'Une erreur est survenue.'}
            actionLabel="Réessayer"
            onAction={manualRefresh}
            busy={refreshing}
          />
        ) : (
          <>
            <div className="toolbar">
              <div className="tabs" role="group" aria-label="Filtrer les offres">
                {TABS.map(({ key, label }) => (
                  <button
                    key={key}
                    type="button"
                    className={`chip${tab === key ? ' is-active' : ''}`}
                    aria-pressed={tab === key}
                    onClick={() => setTab(key)}
                  >
                    {label}
                    <span className="chip-count">{counts[key]}</span>
                  </button>
                ))}
              </div>

              <div className="sort">
                <label className="sort-label" htmlFor="sort-select">
                  Trier par
                </label>
                <div className="select-wrap">
                  <select
                    id="sort-select"
                    className="select"
                    value={sortKey}
                    onChange={(event) => setSortKey(event.target.value as SortKey)}
                  >
                    {SORTS.map(({ key, label }) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <ChevronDownIcon size={18} className="select-chevron" />
                </div>
              </div>
            </div>

            <div className="providers" role="group" aria-label="Filtrer par fournisseur">
              <button
                type="button"
                className={`chip chip-provider${providerKey === 'all' ? ' is-active' : ''}`}
                aria-pressed={providerKey === 'all'}
                onClick={() => setProviderKey('all')}
              >
                Tous les fournisseurs
                <span className="chip-count">{searchedByTab.length}</span>
              </button>
              {providerChips.map((provider) => (
                <button
                  key={provider.key}
                  type="button"
                  className={`chip chip-provider${providerKey === provider.key ? ' is-active' : ''}`}
                  aria-pressed={providerKey === provider.key}
                  onClick={() => setProviderKey(provider.key)}
                >
                  <ProviderAvatar providerKey={provider.key} provider={provider.name} size={18} />
                  {provider.name}
                  <span className="chip-count">{provider.count}</span>
                </button>
              ))}
            </div>

            <section className="grid" aria-busy={refreshing} aria-label="Offres de jeux gratuits">
              {visibleGames.map((game) => (
                <GameCard
                  key={game.id}
                  game={game}
                  seen={isSeen(game)}
                  now={now}
                  onToggleSeen={(game, next) => toggleSeen(game, next)}
                  onOpenDetails={setSelected}
                  onOpenLink={openLink}
                />
              ))}
              {visibleGames.length === 0 && renderEmpty()}
            </section>
          </>
        )}
      </main>

      <footer className="page-footer">
        <span>
          Données fournies par{' '}
          <button
            type="button"
            className="link-btn"
            onClick={() => void window.freeGames.openExternal(GAMERPOWER_URL).catch(() => undefined)}
          >
            GamerPower
          </button>
          . Les offres s'ouvrent dans votre navigateur.
        </span>
        <span className="footer-sep" aria-hidden="true">
          ·
        </span>
        <span>Vos cases cochées restent sur cet ordinateur.</span>
      </footer>

      {selected && (
        <GameDialog
          key={selected.id}
          game={selected}
          seen={isSeen(selected)}
          now={now}
          onToggleSeen={(game, next) => toggleSeen(game, next, true)}
          onOpenLink={openLink}
          onClose={() => setSelected(null)}
        />
      )}

      {snackbar && <Snackbar snackbar={snackbar} onDismiss={dismissSnackbar} />}
    </div>
  );
}
