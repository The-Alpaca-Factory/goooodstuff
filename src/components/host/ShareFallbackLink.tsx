import { useHostDashboardTranslation } from '../../i18n/useHostDashboardTranslation';

export function ShareFallbackLink({ url }: { url: string }) {
  const { t } = useHostDashboardTranslation();
  return (
    <div className="mt-2 rounded-2xl border border-border bg-background p-3 text-sm">
      <p className="text-muted-foreground">{t('copyToShare')}</p>
      <p className="mt-1 select-all break-all font-medium text-ink">{url}</p>
    </div>
  );
}
