import { useHostDashboardTranslation } from '../i18n/useHostDashboardTranslation';
import { useShareScheduleLink } from './useShareScheduleLink';

export function useShareSchedule() {
  const { t } = useHostDashboardTranslation();
  return useShareScheduleLink(t('linkCopied'));
}
