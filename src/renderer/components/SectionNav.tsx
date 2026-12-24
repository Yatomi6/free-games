import type { SectionKey } from '../offersView';
import { GiftIcon, SparklesIcon } from './Icons';

interface SectionNavProps {
  section: SectionKey;
  onSectionChange: (section: SectionKey) => void;
  counts: Record<SectionKey, number>;
}

/** Main navigation: free games or temporary in-game bonuses. */
export function SectionNav({ section, onSectionChange, counts }: SectionNavProps) {
  return (
    <nav className="section-nav" aria-label="Sections">
      <button
        type="button"
        className={`section-tab${section === 'games' ? ' is-active' : ''}`}
        aria-current={section === 'games' ? 'page' : undefined}
        onClick={() => onSectionChange('games')}
      >
        <GiftIcon size={19} />
        Jeux gratuits
        <span className="section-count">{counts.games}</span>
      </button>
      <button
        type="button"
        className={`section-tab${section === 'loot' ? ' is-active' : ''}`}
        aria-current={section === 'loot' ? 'page' : undefined}
        onClick={() => onSectionChange('loot')}
      >
        <SparklesIcon size={19} />
        Bonus en jeu
        <span className="section-count">{counts.loot}</span>
      </button>
    </nav>
  );
}
