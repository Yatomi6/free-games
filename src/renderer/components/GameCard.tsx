import { useState } from 'react';
import type { Game } from '../../shared/types';
import { formatDate, formatPopularity, formatWorth, getEndInfo } from '../utils';
import {
  CheckIcon,
  ClockIcon,
  GamepadIcon,
  GiftIcon,
  InfoIcon,
  OpenInNewIcon,
  SparklesIcon,
  TagIcon,
  TimerIcon,
  TrendingUpIcon,
} from './Icons';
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
  const popularity = formatPopularity(game);
  const rankLabel = game.category === 'loot' && game.popularityRank !== null ? `N°${game.popularityRank}` : '';
  const lootPopularity = [rankLabel, popularity].filter(Boolean).join(' · ');
  const isLoot = game.category === 'loot';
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
          ) : game.permanent ? (
            <span className="badge badge-permanent">
              <SparklesIcon size={14} />
              Gratuit en permanence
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
        {game.gameName && (
          <p className="card-game" title={game.gameName}>
            <GamepadIcon size={14} />
            <span>{game.gameName}</span>
          </p>
        )}
        <button type="button" className="card-title" onClick={() => onOpenDetails(game)} title={game.title}>
          {game.title}
        </button>
        <p className="card-desc">
          {game.description || (isLoot ? 'Aucune description fournie pour ce bonus.' : 'Aucune description fournie pour ce jeu.')}
        </p>
        <div className="card-meta">
          {isLoot && lootPopularity && (
            <span className="meta-item meta-rank" title="Classement par popularité">
              <TrendingUpIcon size={15} />
              {lootPopularity}
            </span>
          )}
          {game.permanent && popularity && (
            <span className="meta-item meta-rank" title="Joueurs simultanés (pic Steam)">
              <TrendingUpIcon size={15} />
              {popularity}
            </span>
          )}
          {worth && (
            <span className="meta-item" title="Valeur estimée de l'offre">
              <TagIcon size={15} />
              Valeur {worth}
            </span>
          )}
          {!game.permanent && (
            <span className={`meta-item${end.tone === 'urgent' ? ' is-urgent' : ''}`} title={end.full}>
              {end.tone === 'urgent' ? <TimerIcon size={15} /> : <ClockIcon size={15} />}
              {game.endDate ? `Fin le ${formatDate(game.endDate)}` : 'Sans date de fin'}
            </span>
          )}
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
          <span className="check-label">{isLoot ? 'Déjà vu' : 'Déjà vue'}</span>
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
