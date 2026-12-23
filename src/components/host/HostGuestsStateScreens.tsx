import { Link } from 'react-router-dom';
import { Lock, Users } from 'lucide-react';
import { useHostGuestsTranslation } from '../../i18n/useHostGuestsTranslation';
import { hostErrorText } from '../../i18n/hostText';

export function GuestsSignInRequired() {
  const { t } = useHostGuestsTranslation();
  return (
    <div className="flex flex-1 flex-col items-center justify-center bg-background px-8 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-secondary text-foreground">
        <Lock size={24} />
      </div>
      <h1 className="gs-title mt-5 text-[28px] text-foreground">
        {t('signInTitle')}
      </h1>
      <p className="mt-2 max-w-[260px] text-[14px] leading-relaxed text-muted-foreground">
        {t('signInBody')}
      </p>
      <Link
        to="/login"
        className="gs-btn mt-6 w-full max-w-[260px] bg-brand px-6 text-brand-foreground shadow-sm"
      >
        {t('host:signIn')}
      </Link>
    </div>
  );
}

export function GuestsListingNotFound({
  loadError,
}: {
  loadError: string | null;
}) {
  const { t } = useHostGuestsTranslation();
  return (
    <div className="flex flex-1 flex-col items-center justify-center bg-background px-8 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-secondary text-foreground">
        <Users size={24} />
      </div>
      <h1 className="gs-title mt-5 text-[30px] text-foreground">
        {t('host:workshopNotFound')}
      </h1>
      <p className="mt-2 max-w-[260px] text-[14px] leading-relaxed text-muted-foreground">
        {loadError
          ? hostErrorText(loadError, t('loadFailed'))
          : t('notFoundBody')}
      </p>
      <Link
        to="/host"
        className="gs-btn mt-6 w-full max-w-[260px] bg-brand px-6 text-brand-foreground shadow-sm"
      >
        {t('host:backToStudio')}
      </Link>
    </div>
  );
}
