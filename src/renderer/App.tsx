import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CatalogPayload, Game, SeenMap } from '../shared/types';
import { EmptyState, ErrorBanner, SkeletonCard, Snackbar, type SnackbarState } from './components/Feedback';
import { GameCard } from './components/GameCard';
import { GameDialog } from './components/GameDialog';
import { CheckCircleIcon, ErrorIcon, GiftIcon, InboxIcon, SearchIcon, SparklesIcon } from './components/Icons';
import { OffersToolbar } from './components/OffersToolbar';
import { SectionNav } from './components/SectionNav';
import { TopBar } from './components/TopBar';
import { deriveOffersView, isGameActive, type SectionKey, type SortKey, type TabKey } from './offersView';
import { formatUpdatedAt } from './utils';

const AUTO_REFRESH_MS = 15 * 60 * 1000;
const LOAD_ERROR = 'Impossible de récupérer les offres. Vérifiez votre connexion internet, puis réessayez.';
const SOURCE_LINKS = [
  { label: 'GamerPower', url: 'https://www.gamerpower.com' },
  { label: 'freetokeep.gg', url: 'https://freetokeep.gg' },
  { label: 'Steam', url: 'https://store.steampowered.com' },
  { label: 'dropsalerts.com', url: 'https://dropsalerts.com' },
];

function setSeenValue(map: SeenMap, id: number, value: boolean): SeenMap {
  const key = String(id);
  const copy = { ...map };
  if (value) copy[key] = new Date().toISOString();
  else delete copy[key];
  return copy;
}

export function App() {
  const [payload, setPayload] = useState<CatalogPayload | null>(null);
  const [seen, setSeen] = useState<SeenMap>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [section, setSection] = useState<SectionKey>('games');
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<TabKey>('unseen');
  const [providerKey, setProviderKey] = useState('all');
  const [sortKey, setSortKey] = useState<SortKey>('recent');
  const [selected, setSelected] = useState<Game | null>(null);
  const [snackbar, setSnackbar] = useState<SnackbarState | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const searchRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);

  const dismissSnackbar = useCallback(() => setSnackbar(null), []);

  // Initial load: catalog (cache or network) and the checked offers.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [catalog, seenMap] = await Promise.all([
          window.freeGames.getCatalog(false),
          window.freeGames.getSeen(),
        ]);
        if (cancelled) return;
        setPayload(catalog);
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

  // Refresh countdowns and expire offers without waiting for the next fetch.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const loadAll = useCallback(async (force: boolean, showProgress: boolean) => {
    if (busyRef.current) return;
    busyRef.current = true;
    if (showProgress) setRefreshing(true);
    try {
      const fresh = await window.freeGames.getCatalog(force);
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

  const switchSection = useCallback(
    (next: SectionKey) => {
      if (next === section) return;
      setSection(next);
      setQuery('');
      setTab('unseen');
      setProviderKey('all');
      setSortKey(next === 'loot' ? 'popular' : 'recent');
      setSelected(null);
    },
    [section],
  );

  const applySeenLocal = useCallback((id: number, value: boolean) => {
    setSeen((previous) => setSeenValue(previous, id, value));
  }, []);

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
      applySeenLocal(game.id, next);
      void commitSeen(game.id, next);
      if (silent) return;
      const listName = game.category === 'loot' ? 'bonus à découvrir' : 'offres à découvrir';
      setSnackbar({
        key: Date.now(),
        message: next ? `« ${game.title} » marqué comme vu` : `« ${game.title} » remis dans les ${listName}`,
        actionLabel: 'Annuler',
        onAction: () => {
          applySeenLocal(game.id, !next);
          void commitSeen(game.id, !next);
        },
      });
    },
    [applySeenLocal, commitSeen],
  );

  const openLink = useCallback((game: Game) => {
    void window.freeGames.openExternal(game.url).catch(() => undefined);
  }, []);

  const allGames = useMemo(() => payload?.games ?? [], [payload]);
  const allLoot = useMemo(() => payload?.loot ?? [], [payload]);
  const isLoot = section === 'loot';
  const items = isLoot ? allLoot : allGames;
  const seenIds = useMemo(() => new Set(Object.keys(seen)), [seen]);
  const isSeen = useCallback((game: Game) => seenIds.has(String(game.id)), [seenIds]);

  // Forget a provider filter when its last offer disappears from the section.
  useEffect(() => {
    if (
      providerKey !== 'all' &&
      payload &&
      !items.some((game) => game.providerKey === providerKey && isGameActive(game, now))
    ) {
      setProviderKey('all');
    }
  }, [providerKey, payload, items, now]);

  const sectionCounts = useMemo<Record<SectionKey, number>>(
    () => ({
      games: allGames.filter((game) => isGameActive(game, now)).length,
      loot: allLoot.filter((game) => isGameActive(game, now)).length,
    }),
    [allGames, allLoot, now],
  );

  const view = useMemo(
    () => deriveOffersView({ games: items, seen, query, tab, providerKey, sortKey, now }),
    [items, seen, query, tab, providerKey, sortKey, now],
  );

  const resetFilters = useCallback(() => {
    setQuery('');
    setProviderKey('all');
    setTab('unseen');
  }, []);

  const errorMessage =
    loadError ??
    (payload?.stale
      ? 'Impossible d’actualiser les offres. Les dernières données enregistrées sont affichées.'
      : (payload?.error ?? null));

  const subtitle =
    loading && !payload
      ? isLoot
        ? 'Chargement des bonus en jeu…'
        : 'Chargement des offres…'
      : payload
        ? `${view.activeCount} ${
            isLoot
              ? 'bonus en jeu'
              : view.activeCount > 1
                ? 'jeux PC gratuits'
                : 'jeu PC gratuit'
          } en ce moment · ${payload.stale ? 'dernière mise à jour' : 'mis à jour'} ${formatUpdatedAt(
            payload.fetchedAt,
            now,
          )}`
        : isLoot
          ? 'Les bonus gratuits en jeu à récupérer en ce moment.'
          : 'Les jeux PC gratuits à récupérer en ce moment.';

  function renderEmpty() {
    if (view.activeCount === 0) {
      return isLoot ? (
        <EmptyState
          icon={<SparklesIcon size={40} />}
          title="Aucun bonus en jeu en ce moment"
          text="Aucun bonus gratuit n'est proposé pour le moment. Revenez un peu plus tard ou actualisez les offres."
          actionLabel="Actualiser"
          onAction={manualRefresh}
          busy={refreshing}
        />
      ) : (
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
    if (view.searchedCount === 0) {
      return (
        <EmptyState
          icon={<SearchIcon size={38} />}
          title="Aucun résultat"
          text={
            isLoot
              ? `Aucun bonus ne correspond à « ${query.trim()} ». Essayez un autre nom de jeu ou de récompense.`
              : `Aucun jeu ne correspond à « ${query.trim()} ». Essayez un autre titre ou un nom de fournisseur.`
          }
          actionLabel="Effacer la recherche"
          onAction={() => setQuery('')}
        />
      );
    }
    if (view.searchedByTabCount === 0) {
      if (tab === 'seen') {
        return isLoot ? (
          <EmptyState
            icon={<CheckCircleIcon size={40} />}
            title="Aucun bonus déjà vu"
            text="Cochez « Déjà vu » sur un bonus pour le retrouver ici plus tard."
            actionLabel="Voir les bonus à découvrir"
            onAction={() => setTab('unseen')}
          />
        ) : (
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
            actionLabel={isLoot ? 'Afficher tous les bonus' : 'Afficher toutes les offres'}
            onAction={() => setTab('all')}
          />
        );
      }
      return (
        <EmptyState
          icon={<CheckCircleIcon size={40} />}
          title="Tout est à jour !"
          text={
            isLoot
              ? 'Vous avez déjà vu tous les bonus disponibles. Les nouveaux bonus apparaîtront ici dès leur publication.'
              : 'Vous avez déjà vu toutes les offres disponibles. Les nouvelles offres apparaîtront ici dès leur publication.'
          }
          actionLabel={isLoot ? 'Afficher tous les bonus' : 'Afficher toutes les offres'}
          onAction={() => setTab('all')}
        />
      );
    }
    return (
      <EmptyState
        icon={<InboxIcon size={40} />}
        title={isLoot ? 'Aucun bonus ici' : 'Aucune offre ici'}
        text="Aucun résultat ne correspond aux filtres sélectionnés."
        actionLabel="Réinitialiser les filtres"
        onAction={resetFilters}
      />
    );
  }

  return (
    <div className="app">
      <TopBar
        query={query}
        onQueryChange={setQuery}
        searchRef={searchRef}
        onRefresh={manualRefresh}
        refreshDisabled={refreshing || (loading && !payload)}
        refreshing={refreshing}
      />

      {refreshing && (
        <div className="progress" role="progressbar" aria-label="Actualisation des offres">
          <span />
        </div>
      )}

      <main className="page">
        <SectionNav section={section} onSectionChange={switchSection} counts={sectionCounts} />

        <div className="page-head">
          <div>
            <h1>{isLoot ? 'Bonus gratuits en jeu' : 'Jeux gratuits du moment'}</h1>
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
            <OffersToolbar
              section={section}
              tab={tab}
              onTabChange={setTab}
              tabCounts={view.tabCounts}
              sortKey={sortKey}
              onSortChange={setSortKey}
              providerKey={providerKey}
              onProviderChange={setProviderKey}
              providerChips={view.providerChips}
              providerTotal={view.searchedByTabCount}
            />

            <section
              className="grid"
              aria-busy={refreshing}
              aria-label={isLoot ? 'Bonus gratuits en jeu' : 'Offres de jeux gratuits'}
            >
              {view.visibleGames.map((game) => (
                <GameCard
                  key={game.id}
                  game={game}
                  seen={isSeen(game)}
                  now={now}
                  onToggleSeen={(target, next) => toggleSeen(target, next)}
                  onOpenDetails={setSelected}
                  onOpenLink={openLink}
                />
              ))}
              {view.visibleGames.length === 0 && renderEmpty()}
            </section>
          </>
        )}
      </main>

      <footer className="page-footer">
        <span>
          Données fournies par{' '}
          {SOURCE_LINKS.map((source, index) => (
            <span key={source.url}>
              {index > 0 && (index === SOURCE_LINKS.length - 1 ? ' et ' : ', ')}
              <button
                type="button"
                className="link-btn"
                onClick={() => void window.freeGames.openExternal(source.url).catch(() => undefined)}
              >
                {source.label}
              </button>
            </span>
          ))}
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
