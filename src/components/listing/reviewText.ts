import i18n from '../../i18n/i18n';
import review from '../../../shared/i18n/locales/en/review';
import { matchMessage } from '../../utils/matchMessage';

// An error with no translation shows the general message, never raw database or network text
export function reviewErrorText(message: string): string {
  const found = matchMessage(message, review.error);
  return i18n.t(`review:error.${found?.key ?? 'general'}`);
}

export const reviewThanksText = () => i18n.t('review:thanks');
