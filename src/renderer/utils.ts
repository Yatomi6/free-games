import type { Game, OfferSource, PopularityKind } from '../shared/types';

/** Lowercases and removes accents so searches ignore case and diacritics. */
export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function timeValue(iso: string | null): number {
  if (!iso) return 0;
  const value = Date.parse(iso);
  return Number.isNaN(value) ? 0 : value;
}

const numberFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const compactFormat = new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 });
const fullNumberFormat = new Intl.NumberFormat('fr-FR');
const dateFormat = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
const timeFormat = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });

/** "$6.99" → "6,99 $", "€9.99" → "9,99 €". Unknown formats are returned as-is. */
export function formatWorth(game: Pick<Game, 'worth' | 'worthValue'>): string | null {
  if (!game.worth) return null;
  if (game.worthValue === null) return game.worth;
  const formatted = numberFormat.format(game.worthValue);
  let currency = '';
  if (game.worth.includes('$')) currency = ' $';
  else if (game.worth.includes('€')) currency = ' €';
  else if (game.worth.includes('£')) currency = ' £';
  return `${formatted}${currency}`.trim();
}

/** "93 410 clics", "50 chaînes en live", "1,2 M joueurs (pic)". */
export function formatPopularity(game: Pick<Game, 'popularity' | 'popularityKind'>): string | null {
  if (game.popularity === null || !game.popularityKind) return null;
  const value = game.popularity;
  const formatted = value >= 10_000 ? compactFormat.format(value) : fullNumberFormat.format(value);
  const kinds: Record<PopularityKind, string> = {
    clicks: 'clics',
    channels: `${value > 1 ? 'chaînes' : 'chaîne'} en live`,
    players: 'joueurs (pic)',
  };
  return `${formatted} ${kinds[game.popularityKind]}`;
}

export function sourceLabel(source: OfferSource): string {
  const labels: Record<OfferSource, string> = {
    gamerpower: 'GamerPower',
    freetokeep: 'freetokeep.gg',
    steam: 'Steam',
    twitch: 'dropsalerts.com',
  };
  return labels[source];
}

export function formatDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return `${dateFormat.format(date)} à ${timeFormat.format(date)}`;
}

/** "à l'instant", "il y a 12 min", "à 14:05" or "le 23 déc. 2026 à 14:05". */
export function formatUpdatedAt(iso: string, now: number): string {
  const then = new Date(iso);
  const diff = now - then.getTime();
  if (diff < 60_000) return "à l'instant";
  if (diff < 3_600_000) return `il y a ${Math.max(1, Math.floor(diff / 60_000))} min`;
  const sameDay = then.toDateString() === new Date(now).toDateString();
  return sameDay ? `à ${timeFormat.format(then)}` : `le ${dateFormat.format(then)} à ${timeFormat.format(then)}`;
}

export interface EndInfo {
  /** Local date and time, or "Sans date de fin". */
  full: string;
  /** Relative or absolute label, e.g. "Se termine dans 8 h" or "Fin le 3 janv. 2027". */
  label: string;
  /** Compact badge shown on the card when time is running out. */
  badge: string | null;
  tone: 'urgent' | 'soon' | 'normal' | 'none';
}

export function getEndInfo(endIso: string | null, now: number): EndInfo {
  if (!endIso) {
    return { full: 'Sans date de fin', label: 'Sans date de fin', badge: null, tone: 'none' };
  }
  const end = timeValue(endIso);
  const full = formatDateTime(endIso);
  const ms = end - now;
  if (ms <= 0) return { full, label: 'Offre terminée', badge: null, tone: 'none' };

  const totalMinutes = Math.floor(ms / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const days = Math.floor(hours / 24);

  const duration = (): string => {
    if (totalMinutes < 1) return "moins d'1 min";
    if (totalMinutes < 60) return `${totalMinutes} min`;
    if (hours < 24) {
      const rest = totalMinutes % 60;
      return hours < 6 && rest > 0 ? `${hours} h ${rest} min` : `${hours} h`;
    }
    return days <= 1 ? '1 jour' : `${days} jours`;
  };

  if (ms < 2 * 86_400_000) {
    const short = duration();
    return { full, label: `Se termine dans ${short}`, badge: `Plus que ${short}`, tone: 'urgent' };
  }
  if (ms < 7 * 86_400_000) {
    return { full, label: `Se termine dans ${duration()}`, badge: null, tone: 'soon' };
  }
  return { full, label: `Fin le ${formatDate(endIso)}`, badge: null, tone: 'normal' };
}
