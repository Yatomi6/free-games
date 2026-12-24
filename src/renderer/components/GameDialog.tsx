import { useEffect, useRef, useState } from 'react';
import type { Game } from '../../shared/types';
import { formatDate, formatDateTime, formatPopularity, formatWorth, getEndInfo, sourceLabel } from '../utils';
import {
  CheckIcon,
  ClockIcon,
  CloseIcon,
  GamepadIcon,
  GiftIcon,
  OpenInNewIcon,
  SparklesIcon,
  TagIcon,
  TimerIcon,
  TrendingUpIcon,
} from './Icons';
import { ProviderAvatar } from './ProviderAvatar';

interface GameDialogProps {
  game: Game;
  seen: boolean;
  now: number;
  onToggleSeen: (game: Game, seen: boolean) => void;
  onOpenLink: (game: Game) => void;
  onClose: () => void;
}

export function GameDialog({ game, seen, now, onToggleSeen, onOpenLink, onClose }: GameDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    document.documentElement.classList.add('modal-open');
    return () => {
      document.documentElement.classList.remove('modal-open');
    };
  }, []);

  const end = getEndInfo(game.endDate, now);
  const worth = formatWorth(game);
  const popularity = formatPopularity(game);
  const isLoot = game.category === 'loot';
  const rankLabel = isLoot && game.popularityRank !== null ? `N°${game.popularityRank}` : '';
  const popularityText = [rankLabel, popularity].filter(Boolean).join(' · ');
  const providerName = game.provider.toLowerCase();
  const platforms = game.platforms.filter(
    (platform) => !/^(pc|drm-free)$/i.test(platform) && platform.toLowerCase() !== providerName,
  );
  const checkboxId = `dialog-seen-${game.id}`;
  const stepsTitle = isLoot
    ? 'Comment obtenir ce bonus'
    : game.permanent
      ? 'Comment jouer gratuitement'
      : 'Comment récupérer le jeu';

  return (
    <dialog
      ref={dialogRef}
      className="game-dialog"
      aria-labelledby="game-dialog-title"
      onClose={onClose}
      onMouseDown={(event) => {
        if (event.target === dialogRef.current) dialogRef.current?.close();
      }}
    >
      <div className="dialog-scroll">
        <div className="dialog-hero">
          {game.image && !imageFailed ? (
            <img src={game.image} alt="" draggable={false} onError={() => setImageFailed(true)} />
          ) : (
            <div className="dialog-hero-fallback">
              <GiftIcon size={56} />
            </div>
          )}
          <button
            type="button"
            className="icon-btn dialog-close"
            onClick={() => dialogRef.current?.close()}
            aria-label="Fermer la fenêtre de détails"
            title="Fermer"
          >
            <CloseIcon size={22} />
          </button>
        </div>

        <div className="dialog-body">
          <div className="dialog-provider">
            <ProviderAvatar providerKey={game.providerKey} provider={game.provider} size={24} />
            <span className="dialog-provider-name">{game.provider}</span>
            {platforms.length > 0 && <span className="dialog-platforms">· {platforms.join(' · ')}</span>}
          </div>

          {game.gameName && (
            <p className="dialog-game">
              <GamepadIcon size={16} />
              <span>{game.gameName}</span>
            </p>
          )}

          <h2 className="dialog-title" id="game-dialog-title">
            {game.title}
          </h2>

          <div className="dialog-pills">
            {popularityText && (
              <span className="meta-pill meta-pop">
                <TrendingUpIcon size={15} />
                {popularityText}
              </span>
            )}
            {worth && (
              <span className="meta-pill green">
                <TagIcon size={15} />
                Valeur {worth}
              </span>
            )}
            {game.permanent ? (
              <span className="meta-pill green">
                <SparklesIcon size={15} />
                Gratuit en permanence
              </span>
            ) : (
              <>
                <span
                  className={`meta-pill${end.tone === 'urgent' ? ' warn' : end.tone === 'soon' ? ' warn-soft' : ''}`}
                >
                  {end.tone === 'urgent' ? <TimerIcon size={15} /> : <ClockIcon size={15} />}
                  {end.label}
                </span>
                {game.endDate && (
                  <span className="meta-pill">
                    <ClockIcon size={15} />
                    Fin le {formatDate(game.endDate)}
                  </span>
                )}
              </>
            )}
          </div>

          <p className="dialog-desc">
            {game.description ||
              (isLoot ? 'Aucune description fournie pour ce bonus.' : 'Aucune description fournie pour ce jeu.')}
          </p>

          {game.instructions.length > 0 && (
            <section className="dialog-steps" aria-labelledby="game-dialog-steps">
              <h3 className="dialog-section-title" id="game-dialog-steps">
                {stepsTitle}
              </h3>
              <ol className="steps">
                {game.instructions.map((step, index) => (
                  <li key={index}>{step}</li>
                ))}
              </ol>
            </section>
          )}

          <p className="dialog-source">
            {game.publishedAt ? `Offre publiée le ${formatDateTime(game.publishedAt)} · ` : ''}
            Source : {sourceLabel(game.source)}
          </p>
        </div>
      </div>

      <div className="dialog-footer">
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
        <button type="button" className="btn btn-text" onClick={() => dialogRef.current?.close()}>
          Fermer
        </button>
        <button type="button" className="btn btn-filled" onClick={() => onOpenLink(game)}>
          Voir l'offre
          <OpenInNewIcon size={16} />
        </button>
      </div>
    </dialog>
  );
}
