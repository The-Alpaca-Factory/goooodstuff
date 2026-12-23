import { useAccountTranslation } from '../../i18n/useAccountTranslation';
export function LoginOrDivider() {
  const { t } = useAccountTranslation();
  return (
    <div className="flex w-full items-center gap-3">
      <div className="h-px flex-1 bg-border" />
      <span className="text-[15px] font-normal text-muted-foreground">
        {t('login.or')}
      </span>
      <div className="h-px flex-1 bg-border" />
    </div>
  );
}
