import type { FreeGamesApi } from '../shared/types';

declare global {
  interface Window {
    freeGames: FreeGamesApi;
  }
}

export {};
