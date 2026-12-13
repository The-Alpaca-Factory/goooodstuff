import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { Booking, Listing, PromptPayQrConfig } from '../types';
import type { PersistedState } from './persistedState';

// Memory only: never written to localStorage
export interface StoreState extends PersistedState {
  bookings: Booking[];
  hostWorkshops: Listing[];
  hostPromptPayQr: PromptPayQrConfig | null;
}

export type SetPersistedState = Dispatch<SetStateAction<StoreState>>;

export interface StoreActionRefs {
  stateRef: MutableRefObject<StoreState>;
  publicListingsRef: MutableRefObject<Listing[]>;
}
