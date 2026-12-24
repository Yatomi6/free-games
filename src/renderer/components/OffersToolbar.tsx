import type { ProviderChip, SortKey, TabKey } from '../offersView';
import { ChevronDownIcon } from './Icons';
import { ProviderAvatar } from './ProviderAvatar';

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

interface OffersToolbarProps {
  tab: TabKey;
  onTabChange: (tab: TabKey) => void;
  tabCounts: Record<TabKey, number>;
  sortKey: SortKey;
  onSortChange: (sort: SortKey) => void;
  providerKey: string;
  onProviderChange: (key: string) => void;
  providerChips: ProviderChip[];
  /** Number of games in the current tab, used for the "Tous les fournisseurs" chip. */
  providerTotal: number;
}

/** Tabs, sort selector and provider filter chips. */
export function OffersToolbar({
  tab,
  onTabChange,
  tabCounts,
  sortKey,
  onSortChange,
  providerKey,
  onProviderChange,
  providerChips,
  providerTotal,
}: OffersToolbarProps) {
  return (
    <>
      <div className="toolbar">
        <div className="tabs" role="group" aria-label="Filtrer les offres">
          {TABS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              className={`chip${tab === key ? ' is-active' : ''}`}
              aria-pressed={tab === key}
              onClick={() => onTabChange(key)}
            >
              {label}
              <span className="chip-count">{tabCounts[key]}</span>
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
              onChange={(event) => onSortChange(event.target.value as SortKey)}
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
          onClick={() => onProviderChange('all')}
        >
          Tous les fournisseurs
          <span className="chip-count">{providerTotal}</span>
        </button>
        {providerChips.map((provider) => (
          <button
            key={provider.key}
            type="button"
            className={`chip chip-provider${providerKey === provider.key ? ' is-active' : ''}`}
            aria-pressed={providerKey === provider.key}
            onClick={() => onProviderChange(provider.key)}
          >
            <ProviderAvatar providerKey={provider.key} provider={provider.name} size={18} />
            {provider.name}
            <span className="chip-count">{provider.count}</span>
          </button>
        ))}
      </div>
    </>
  );
}
