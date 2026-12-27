import {
  queryOptions,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import { queryKeys } from './queryKeys';
import { unwrapService } from './queryResult';
import { ownRead } from './ownRead';
import type { StudioRow } from './supabase';
import { fetchHostStudioBookingSummaries } from '../services/hostGuestsService';
import {
  fetchMyListingBySlug,
  fetchMyStudioListings,
  type FetchMyListingResult,
  type FetchMyStudioListingsResult,
} from '../services/hostListingsService';
import {
  fetchMyStudio,
  type FetchMyStudioResult,
} from '../services/studioService';
import type { Listing } from '../../shared/types';

export type HostStudioData = Omit<FetchMyStudioResult, 'error'>;
export type HostListingsData = Omit<FetchMyStudioListingsResult, 'error'>;
export type HostListingData = Omit<FetchMyListingResult, 'error'>;

export const hostStudioQuery = (userId: string) =>
  queryOptions({
    queryKey: queryKeys.hostStudio(userId),
    queryFn: (context) =>
      unwrapService(ownRead(context, () => fetchMyStudio())),
    staleTime: 0,
  });

export const hostListingsQuery = (userId: string) =>
  queryOptions({
    queryKey: queryKeys.hostListings(userId),
    queryFn: (context) =>
      unwrapService(ownRead(context, () => fetchMyStudioListings())),
    staleTime: 0,
  });

// The Guest List reads this same key: keep the data shape { studio, listing }.
export const hostListingQuery = (userId: string, slug: string) =>
  queryOptions({
    queryKey: queryKeys.hostListing(userId, slug),
    queryFn: (context) =>
      unwrapService(ownRead(context, () => fetchMyListingBySlug(slug))),
    staleTime: 0,
  });

export const hostBookingSummariesQuery = (userId: string, studioId: string) =>
  queryOptions({
    queryKey: queryKeys.hostBookingSummaries(userId, studioId),
    queryFn: (context) =>
      unwrapService(
        ownRead(context, () => fetchHostStudioBookingSummaries(studioId)),
      ),
    staleTime: 0,
  });

function studioScopes(userId: string): Array<{ queryKey: QueryKey }> {
  return [
    { queryKey: queryKeys.hostStudio(userId) },
    { queryKey: queryKeys.hostListings(userId) },
    { queryKey: queryKeys.hostListingScope(userId) },
  ];
}

// Cancel first: an older read that finishes later must not bring the old Studio back.
async function cancelHostReads(client: QueryClient, userId: string) {
  await Promise.all(
    studioScopes(userId).map((filters) => client.cancelQueries(filters)),
  );
}

function refetchHostReads(client: QueryClient, userId: string) {
  for (const filters of studioScopes(userId)) {
    void client.invalidateQueries(filters);
  }
}

// For a Studio change this screen did not make, such as Host onboarding. Does not wait for the reads.
export async function invalidateHostStudioReads(
  client: QueryClient,
  userId: string,
): Promise<void> {
  await cancelHostReads(client, userId);
  refetchHostReads(client, userId);
}

function isHostReadInFlight(client: QueryClient, userId: string): boolean {
  return studioScopes(userId).some((filters) => client.isFetching(filters) > 0);
}

export async function storeSavedStudio(
  client: QueryClient,
  userId: string,
  studio: StudioRow,
): Promise<void> {
  const readInFlight = isHostReadInFlight(client, userId);
  await cancelHostReads(client, userId);
  // An entry without data (a failed first read) still gets the Studio; a removed entry (sign-out) stays removed
  const studioKey = queryKeys.hostStudio(userId);
  if (client.getQueryCache().find({ queryKey: studioKey, exact: true })) {
    client.setQueryData<HostStudioData>(studioKey, { studio });
  }
  client.setQueryData<HostListingsData>(
    queryKeys.hostListings(userId),
    (prev) => prev && { ...prev, studio },
  );
  // A form fills only from a real read, so an opened Listing is read again instead of patched
  void client.invalidateQueries({
    queryKey: queryKeys.hostListingScope(userId),
  });
  // The cancelled read may hold a newer Studio, so read again.
  if (readInFlight) refetchHostReads(client, userId);
}

export async function storeSavedListing(
  client: QueryClient,
  userId: string,
  saved: Listing,
  previousSlug?: string,
): Promise<void> {
  const readInFlight = isHostReadInFlight(client, userId);
  await cancelHostReads(client, userId);
  client.setQueryData<HostListingsData>(
    queryKeys.hostListings(userId),
    (prev) =>
      prev && {
        ...prev,
        listings: prev.listings.some((item) => item.id === saved.id)
          ? prev.listings.map((item) => (item.id === saved.id ? saved : item))
          : [saved, ...prev.listings],
      },
  );
  if (previousSlug && previousSlug !== saved.slug) {
    client.removeQueries({
      queryKey: queryKeys.hostListing(userId, previousSlug),
    });
  }
  client.setQueryData<HostListingData>(
    queryKeys.hostListing(userId, saved.slug),
    (prev) => prev && { ...prev, listing: saved },
  );
  if (readInFlight) refetchHostReads(client, userId);
}

export async function storeDuplicatedListing(
  client: QueryClient,
  userId: string,
  duplicated: Listing,
): Promise<void> {
  await storeSavedListing(client, userId, duplicated);
  void client.invalidateQueries({
    queryKey: queryKeys.hostListings(userId),
  });
}

export async function storeDeletedListing(
  client: QueryClient,
  userId: string,
  deleted: Listing,
): Promise<void> {
  const readInFlight = isHostReadInFlight(client, userId);
  await cancelHostReads(client, userId);
  client.setQueryData<HostListingsData>(
    queryKeys.hostListings(userId),
    (prev) =>
      prev && {
        ...prev,
        listings: prev.listings.filter((item) => item.id !== deleted.id),
      },
  );
  client.removeQueries({
    queryKey: queryKeys.hostListing(userId, deleted.slug),
  });
  if (readInFlight) refetchHostReads(client, userId);
}
