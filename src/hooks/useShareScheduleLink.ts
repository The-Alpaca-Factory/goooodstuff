import { useState } from 'react';
import { track, type AnalyticsProps } from '../services/analytics';
import { useAppStore } from '../store/appStore';
import { buildShareUrl, shareLink } from '../utils/shareLink';

// The caller gives the toast text, so a public page does not load Host Studio text
export function useShareScheduleLink(copiedMessage: string) {
  const { showToast } = useAppStore();
  // Set when the link could be neither shared nor copied, so the person copies it by hand
  const [fallback, setFallback] = useState<{
    path: string;
    url: string;
  } | null>(null);

  const share = async (
    target: NonNullable<AnalyticsProps['target']>,
    title: string,
    path: string,
  ) => {
    const url = buildShareUrl(
      path,
      window.location.origin,
      import.meta.env.BASE_URL,
    );
    const result = await shareLink(title, url, {
      share: navigator.share?.bind(navigator),
      clipboard: navigator.clipboard,
    });
    if (result === 'copied') showToast(copiedMessage);
    setFallback(result === 'failed' ? { path, url } : null);
    if (result === 'shared' || result === 'copied') {
      track('schedule_shared', { target, result });
    }
  };

  return { share, fallback };
}
