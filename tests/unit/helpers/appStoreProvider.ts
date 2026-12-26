import { createElement, useState, type ComponentProps } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../../../src/lib/queryClient';
import { AppStoreProvider as Provider } from '../../../src/store/AppStoreContext';

// The store reads Saved Listings with TanStack Query, so it needs a client
export function AppStoreProvider(props: ComponentProps<typeof Provider>) {
  const [client] = useState(createQueryClient);
  return createElement(
    QueryClientProvider,
    { client },
    createElement(Provider, props),
  );
}
