import { useEffect, type ReactNode } from 'react';
import { ErrorIcon, RefreshIcon } from './Icons';

export function SkeletonCard() {
  return (
    <div className="card card-skeleton" aria-hidden="true">
      <div className="skeleton skeleton-media" />
      <div className="card-body">
        <div className="skeleton skeleton-line" style={{ width: '70%', height: 18 }} />
        <div className="skeleton skeleton-line" style={{ width: '100%' }} />
        <div className="skeleton skeleton-line" style={{ width: '94%' }} />
        <div className="skeleton skeleton-line" style={{ width: '58%' }} />
        <div className="skeleton skeleton-line" style={{ width: '46%', marginTop: 4 }} />
      </div>
      <div className="card-footer">
        <div className="skeleton skeleton-line" style={{ width: 92, height: 20 }} />
        <span className="spacer" />
        <div className="skeleton skeleton-pill" />
      </div>
    </div>
  );
}

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  text: string;
  actionLabel?: string;
  onAction?: () => void;
  busy?: boolean;
}

export function EmptyState({ icon, title, text, actionLabel, onAction, busy }: EmptyStateProps) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <h2 className="empty-title">{title}</h2>
      <p className="empty-text">{text}</p>
      {actionLabel && onAction && (
        <button type="button" className="btn btn-tonal empty-action" onClick={onAction} disabled={busy}>
          {busy ? <RefreshIcon size={18} className="spin" /> : null}
          {actionLabel}
        </button>
      )}
    </div>
  );
}

interface ErrorBannerProps {
  message: string;
  onRetry: () => void;
  retrying: boolean;
}

export function ErrorBanner({ message, onRetry, retrying }: ErrorBannerProps) {
  return (
    <div className="banner" role="alert">
      <ErrorIcon size={20} />
      <span className="banner-text">{message}</span>
      <button type="button" className="btn btn-text btn-sm banner-action" onClick={onRetry} disabled={retrying}>
        Réessayer
      </button>
    </div>
  );
}

export interface SnackbarState {
  key: number;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface SnackbarProps {
  snackbar: SnackbarState;
  onDismiss: () => void;
}

export function Snackbar({ snackbar, onDismiss }: SnackbarProps) {
  useEffect(() => {
    const timer = window.setTimeout(onDismiss, 6000);
    return () => window.clearTimeout(timer);
  }, [snackbar.key, onDismiss]);

  return (
    <div className="snackbar" role="status" aria-live="polite">
      <span className="snackbar-text">{snackbar.message}</span>
      {snackbar.actionLabel && snackbar.onAction && (
        <button
          type="button"
          className="snackbar-action"
          onClick={() => {
            snackbar.onAction?.();
            onDismiss();
          }}
        >
          {snackbar.actionLabel}
        </button>
      )}
    </div>
  );
}
