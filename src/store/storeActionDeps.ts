import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { Listing } from '../types';
import type { PersistedState } from './persistedState';

export type SetPersistedState = Dispatch<SetStateAction<PersistedState>>;

export interface StoreActionRefs {
  stateRef: MutableRefObject<PersistedState>;
  publicListingsRef: MutableRefObject<Listing[]>;
}
