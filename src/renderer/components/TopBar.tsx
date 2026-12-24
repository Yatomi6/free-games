import { useCallback, useEffect, useState, type RefObject } from 'react';
import { CloseIcon, DarkModeIcon, LightModeIcon, RefreshIcon, SearchIcon } from './Icons';
import { Logo } from './Logo';

const THEME_STORAGE_KEY = 'free-games-theme';

type Theme = 'light' | 'dark';

interface TopBarProps {
  query: string;
  onQueryChange: (value: string) => void;
  searchRef: RefObject<HTMLInputElement | null>;
  onRefresh: () => void;
  refreshDisabled: boolean;
  refreshing: boolean;
}

/** Application bar: brand, search field, refresh button and light/dark toggle. */
export function TopBar({ query, onQueryChange, searchRef, onRefresh, refreshDisabled, refreshing }: TopBarProps) {
  const [theme, setTheme] = useState<Theme>(() =>
    document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Storage can be unavailable; the theme still applies for this session.
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((previous) => (previous === 'dark' ? 'light' : 'dark'));
  }, []);

  return (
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
          placeholder="Rechercher un jeu, un bonus, un fournisseur…"
          aria-label="Rechercher un jeu, un bonus ou un fournisseur"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          spellCheck={false}
          autoComplete="off"
        />
        {query && (
          <button
            type="button"
            className="icon-btn search-clear"
            onClick={() => {
              onQueryChange('');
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
          onClick={onRefresh}
          disabled={refreshDisabled}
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
  );
}
