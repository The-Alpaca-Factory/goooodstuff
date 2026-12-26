import { useState } from 'react';
import { useHostDashboardTranslation } from '../i18n/useHostDashboardTranslation';
import { track, type AnalyticsProps } from '../services/analytics';
import { useAppStore } from '../store/appStore';
import { buildShareUrl, shareLink } from '../utils/shareLink';

export function useShareSchedule() {
  const { showToast } = useAppStore();
  const { t } = useHostDashboardTranslation();
  // Set when the link could be neither shared nor copied, so the Host copies it by hand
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
    if (result === 'copied') showToast(t('linkCopied'));
    setFallback(result === 'failed' ? { path, url } : null);
    if (result === 'shared' || result === 'copied') {
      track('schedule_shared', { target, result });
    }
  };

  return { share, fallback };
}
