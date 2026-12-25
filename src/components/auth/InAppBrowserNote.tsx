import { Info } from 'lucide-react';
import { useAccountTranslation } from '../../i18n/useAccountTranslation';

// Google refuses to sign in inside the browser of LINE, Facebook or Instagram
export function InAppBrowserNote() {
  const { t } = useAccountTranslation();
  return (
    <p className="flex items-start gap-2 rounded-2xl border border-border bg-secondary px-3.5 py-3 text-[12.5px] font-medium leading-snug text-foreground">
      <Info size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>{t('providers.inAppGoogle')}</span>
    </p>
  );
}
