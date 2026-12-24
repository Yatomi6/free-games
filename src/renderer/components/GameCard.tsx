import { useState } from 'react';
import type { Game } from '../../shared/types';
import { formatDate, formatWorth, getEndInfo } from '../utils';
import { CheckIcon, ClockIcon, GiftIcon, InfoIcon, OpenInNewIcon, TagIcon, TimerIcon } from './Icons';
import { ProviderAvatar } from './ProviderAvatar';

interface GameCardProps {
  game: Game;
  seen: boolean;
  now: number;
  onToggleSeen: (game: Game, seen: boolean) => void;
  onOpenDetails: (game: Game) => void;
  onOpenLink: (game: Game) => void;
}

export function GameCard({ game, seen, now, onToggleSeen, onOpenDetails, onOpenLink }: GameCardProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const end = getEndInfo(game.endDate, now);
  const worth = formatWorth(game);
  const checkboxId = `seen-${game.id}`;

  return (
    <article className={`card${seen ? ' is-seen' : ''}`}>
      <div className="card-media" onClick={() => onOpenDetails(game)} aria-hidden="true">
        {game.image && !imageFailed ? (
          <img
            src={game.image}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setImageFailed(true)}
          />
        ) : (
          <span className="card-media-fallback">
            <GiftIcon size={44} />
          </span>
        )}
        <div className="card-badges">
          <span className="badge badge-provider">
            <ProviderAvatar providerKey={game.providerKey} provider={game.provider} size={18} />
            {game.provider}
          </span>
          {seen ? (
            <span className="badge badge-seen">
              <CheckIcon size={14} />
              Vue
            </span>
          ) : end.badge ? (
            <span className="badge badge-urgent">
              <TimerIcon size={14} />
              {end.badge}
            </span>
          ) : null}
        </div>
      </div>

      <div className="card-body">
        <button type="button" className="card-title" onClick={() => onOpenDetails(game)} title={game.title}>
          {game.title}
        </button>
        <p className="card-desc">{game.description || 'Aucune description fournie pour ce jeu.'}</p>
        <div className="card-meta">
          {worth && (
            <span className="meta-item" title="Valeur estimée du jeu">
              <TagIcon size={15} />
              Valeur {worth}
            </span>
          )}
          <span className={`meta-item${end.tone === 'urgent' ? ' is-urgent' : ''}`} title={end.full}>
            {end.tone === 'urgent' ? <TimerIcon size={15} /> : <ClockIcon size={15} />}
            {game.endDate ? `Fin le ${formatDate(game.endDate)}` : 'Sans date de fin'}
          </span>
        </div>
      </div>

      <div className="card-footer">
        <label className={`check${seen ? ' is-checked' : ''}`} htmlFor={checkboxId}>
          <input
            id={checkboxId}
            type="checkbox"
            checked={seen}
            onChange={(event) => onToggleSeen(game, event.target.checked)}
          />
          <span className="check-box">
            <CheckIcon size={14} />
          </span>
          <span className="check-label">Déjà vue</span>
        </label>
        <span className="spacer" />
        <button type="button" className="btn btn-text btn-sm" onClick={() => onOpenDetails(game)}>
          <InfoIcon size={17} />
          Détails
        </button>
        <button type="button" className="btn btn-filled btn-sm" onClick={() => onOpenLink(game)}>
          Voir l'offre
          <OpenInNewIcon size={15} />
        </button>
      </div>
    </article>
  );
}
