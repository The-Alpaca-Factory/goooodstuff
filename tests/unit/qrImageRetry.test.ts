// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({ createQrLink: vi.fn() }));

vi.mock('../../src/lib/supabase', () => ({ getSupabase: async () => ({}) }));
vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => ({ user: { id: 'u1' } }),
}));
vi.mock('../../src/services/paymentQrService', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createQrLink: mocks.createQrLink,
}));
vi.mock('../../src/services/hostListingsService', () => ({
  uploadListingAsset: vi.fn(),
}));

import { PromptPayQrCard } from '../../src/components/booking/PromptPayQrCard';
import { PromptPayQrUploader } from '../../src/components/host/PromptPayQrUploader';
import { useQrImageLink } from '../../src/hooks/useQrImageLink';

const REFERENCE =
  'https://x.supabase.co/storage/v1/object/authenticated/promptpay-qrs-private/u1/qr.png';
const LINK = 'https://x.supabase.co/signed/qr.png';
const config = { qrImageUrl: REFERENCE, accountName: 'Host' };

function PayCard() {
  const image = useQrImageLink(REFERENCE);
  return createElement(PromptPayQrCard, {
    hostName: 'Host',
    staticPromptPay: config,
    hasStaticPromptPay: true,
    imageSrc: image.src,
    imageFailed: image.failed,
    onImageError: image.reload,
    onImageRetry: image.retry,
    paymentError: null,
    onRetry: vi.fn(),
    totalPrice: 100,
    copiedId: false,
    busy: null,
    onSaveQr: vi.fn(),
    onCopyId: vi.fn(),
  });
}

let root: Root;
let container: HTMLDivElement;

const flush = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

beforeEach(() => {
  mocks.createQrLink.mockReset();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('a QR link that cannot be signed', () => {
  it.each([
    ['the Pay page card', createElement(PayCard)],
    [
      'the Host preview',
      createElement(PromptPayQrUploader, {
        value: config,
        onChange: vi.fn(),
        onUploadStart: vi.fn(),
        isSaving: false,
      }),
    ],
  ])('shows a message and recovers on %s', async (_name, element) => {
    mocks.createQrLink.mockResolvedValueOnce(null).mockResolvedValue(LINK);
    await act(async () => {
      root.render(
        createElement(
          QueryClientProvider,
          {
            client: new QueryClient({
              defaultOptions: { queries: { retry: false } },
            }),
          },
          element,
        ),
      );
    });
    await vi.waitFor(
      async () => {
        await flush();
        expect(container.textContent).toContain('Could not load the QR image');
      },
      { timeout: 10_000 },
    );

    const retry = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Try again',
    )!;
    await act(async () => retry.click());
    await flush();

    expect(container.querySelector(`img[src="${LINK}"]`)).not.toBeNull();
    expect(container.textContent).not.toContain('Could not load the QR image');
  });
});
