import { Compass } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { usePageTitle } from '../hooks/usePageTitle';

export default function NotFoundPage() {
  const { t } = useTranslation('common');
  usePageTitle(t('notFoundPage.title'));
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-secondary text-foreground">
        <Compass size={26} aria-hidden />
      </div>
      <h1 className="gs-title mt-5 text-3xl text-foreground">
        {t('notFoundPage.title')}
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {t('notFoundPage.body')}
      </p>
      <Link
        to="/discover"
        className="gs-btn mt-6 w-full max-w-[260px] bg-brand px-6 text-brand-foreground"
      >
        {t('notFoundPage.back')}
      </Link>
    </div>
  );
}
