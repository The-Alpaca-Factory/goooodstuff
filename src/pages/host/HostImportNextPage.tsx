import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Check } from 'lucide-react';
import { LoadingScreen } from '../../components/LoadingScreen';
import { useFeatureFlagsQuery } from '../../hooks/useFeatureFlag';
import { usePageTitle } from '../../hooks/usePageTitle';
import { useHostListingTranslation } from '../../i18n/useHostListingTranslation';
import { queryKeys } from '../../lib/queryKeys';
import { useAuthSession } from '../../store/auth';
import {
  unusedWorkshops,
  type LastScheduleImport,
} from '../../utils/scheduleImportReview';

// A flags request that hangs must not keep the Host on a loading screen
const FLAGS_WAIT_MS = 5_000;

// After a new Listing is saved: the other workshops of the same Schedule Import
export default function HostImportNextPage() {
  const { t } = useHostListingTranslation();
  const { user, authLoading } = useAuthSession();
  const client = useQueryClient();
  const navigate = useNavigate();
  const { state } = useLocation();
  const flags = useFeatureFlagsQuery();
  // Unknown is not off: a reload must not leave before the Worker answers
  const unanswered = !flags.data && !flags.isError;
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    if (authLoading || !unanswered) return;
    const timer = setTimeout(() => setGaveUp(true), FLAGS_WAIT_MS);
    return () => clearTimeout(timer);
  }, [authLoading, unanswered]);
  const loading = authLoading || (unanswered && !gaveUp);
  const headingRef = useRef<HTMLHeadingElement>(null);
  usePageTitle(t('scheduleImport.next.pageTitle'));
  // The form that had the focus is gone
  useEffect(() => headingRef.current?.focus(), [loading]);

  if (loading) return <LoadingScreen message={t('common:loading')} />;

  // Gone after a reload or a sign-in by another User
  const key = queryKeys.lastScheduleImport(user?.id ?? '');
  const last = user ? client.getQueryData<LastScheduleImport>(key) : undefined;
  const workshops = last ? unusedWorkshops(last) : [];
  if (
    flags.data?.['ai-schedule-import'] !== true ||
    !last?.saved ||
    workshops.length === 0
  ) {
    return <Navigate to="/host" state={state} replace />;
  }

  const create = (pick: string) => {
    client.setQueryData<LastScheduleImport>(key, {
      ...last,
      createNext: pick,
    });
    navigate('/host/new', { state, replace: true });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-background px-6 pb-8 pt-10">
      <div className="text-center">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-secondary text-foreground">
          <Check size={28} aria-hidden="true" />
        </span>
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="gs-title mt-5 break-words text-[28px] text-foreground outline-none"
        >
          {t(
            last.saved.published
              ? 'scheduleImport.next.published'
              : 'scheduleImport.next.draft',
            { title: last.saved.title },
          )}
        </h1>
        <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
          {t('scheduleImport.next.body', { count: workshops.length })}
        </p>
      </div>
      <ul className="mt-6 space-y-2">
        {workshops.map((workshop) => (
          <li
            key={workshop.key}
            className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3"
          >
            <div className="min-w-0 flex-1">
              <p className="break-words text-[14px] font-bold text-foreground">
                {workshop.label}
              </p>
              <p className="text-[12px] text-muted-foreground">
                {t('scheduleImport.next.found', { count: workshop.dates })}
              </p>
            </div>
            <button
              type="button"
              onClick={() => create(workshop.key)}
              aria-label={t('scheduleImport.next.createNamed', {
                title: workshop.label,
              })}
              className="shrink-0 rounded-full border border-ink bg-card px-4 py-2 text-[13px] font-bold text-foreground transition hover:bg-secondary active:scale-95"
            >
              {t('scheduleImport.next.create')}
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => navigate('/host', { state, replace: true })}
        className="mt-6 w-full shrink-0 rounded-2xl bg-ink px-4 py-3 text-[14px] font-bold text-ink-foreground transition active:scale-[0.99]"
      >
        {t('host:backToStudio')}
      </button>
    </div>
  );
}
