import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Share2 } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ConnectionFailed } from '../components/ConnectionFailed';
import { LoadingScreen } from '../components/LoadingScreen';
import { OfflineScreen } from '../components/OfflineScreen';
import { ScheduleSessionRow } from '../components/studio/ScheduleSessionRow';
import { getBangkokDateIso } from '../../shared/data/listings';
import { useOnline } from '../hooks/useConnectivity';
import { useRetryOnRecovery } from '../hooks/useRetryOnRecovery';
import { useShareScheduleLink } from '../hooks/useShareScheduleLink';
import { useNeighborhoodLabel } from '../i18n/useLabels';
import { useLanguage } from '../i18n/useLanguage';
import { useStudioScheduleTranslation } from '../i18n/useStudioScheduleTranslation';
import { queryKeys } from '../lib/queryKeys';
import { track } from '../services/analytics';
import { fetchStudioSchedule } from '../services/studioScheduleService';
import { formatDateShort } from '../../shared/utils/format';
import {
  createStudioScheduleOrigin,
  getScheduleOrigin,
  getScheduleTarget,
  getStudioSchedulePath,
} from '../../shared/utils/navigation';
import { scheduleEndDate } from '../utils/scheduleWindows';
import { usePageTitle } from '../hooks/usePageTitle';

const ROUND_BUTTON =
  'flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground transition hover:bg-secondary active:scale-95';

export default function StudioSchedulePage() {
  const { slug = '' } = useParams<{ slug: string }>();
  // Keyed, so another Studio starts again at 4 weeks
  return <StudioSchedule key={slug} slug={slug} />;
}

function StudioSchedule({ slug }: { slug: string }) {
  const { t } = useStudioScheduleTranslation();
  const language = useLanguage();
  const neighborhoodName = useNeighborhoodLabel();
  const location = useLocation();
  const navigate = useNavigate();
  const online = useOnline();
  const back = getScheduleOrigin(location.state);
  const { share, fallback } = useShareScheduleLink(t('linkCopied'));
  const [windows, setWindows] = useState(1);

  const { data, isError, isPending, refetch } = useQuery({
    queryKey: queryKeys.studioSchedule(slug),
    queryFn: () => fetchStudioSchedule(slug),
    staleTime: 0,
  });
  // Saved data stays on screen when a later read fails
  const readFailed = isError && data === undefined;
  const retry = useCallback(() => refetch({ cancelRefetch: false }), [refetch]);
  useRetryOnRecovery(readFailed, retry);

  const foundSlug = data?.studio.slug;
  useEffect(() => {
    if (foundSlug) track('studio_schedule_viewed');
  }, [foundSlug]);

  const entries = useMemo(
    () =>
      (data?.listings ?? [])
        .flatMap((listing) =>
          (listing.sessions ?? []).map((session) => ({ listing, session })),
        )
        .sort(
          (a, b) =>
            Date.parse(a.session.startsAt) - Date.parse(b.session.startsAt) ||
            a.listing.title.localeCompare(b.listing.title),
        ),
    [data],
  );
  const endDate = scheduleEndDate(
    entries.map(({ session }) => session.dateIso),
    getBangkokDateIso(),
    windows,
  );
  const shown = entries.filter(({ session }) => session.dateIso < endDate);
  const days = [...new Set(shown.map(({ session }) => session.dateIso))];

  usePageTitle(
    readFailed || isPending ? null : (data?.studio.name ?? t('notFound')),
  );

  if (readFailed) {
    return online ? (
      <ConnectionFailed onRetry={retry}>
        <Link
          to="/discover"
          className="mt-4 text-sm font-bold text-foreground underline"
        >
          {t('backToDiscover')}
        </Link>
      </ConnectionFailed>
    ) : (
      <OfflineScreen onRetry={() => void retry()} />
    );
  }

  if (isPending) return <LoadingScreen message={t('loading')} />;

  if (!data) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
        <h1 className="gs-title text-3xl text-foreground">{t('notFound')}</h1>
        <Link
          to="/discover"
          className="gs-btn mt-6 w-full max-w-[260px] bg-brand px-6 text-brand-foreground"
        >
          {t('backToDiscover')}
        </Link>
      </div>
    );
  }

  const { studio } = data;
  const origin = createStudioScheduleOrigin(studio.slug, back);
  const handleBack = () => {
    const target = getScheduleTarget(back);
    navigate(target.to, { replace: true, state: target.state });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <header className="flex shrink-0 items-center justify-between px-5 pb-3 pt-5">
        <button
          type="button"
          onClick={handleBack}
          aria-label={t('back')}
          className={ROUND_BUTTON}
        >
          <ArrowLeft size={18} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() =>
            void share(
              'studio',
              studio.name,
              getStudioSchedulePath(studio.slug),
            )
          }
          aria-label={t('share')}
          className={ROUND_BUTTON}
        >
          <Share2 size={18} aria-hidden="true" />
        </button>
      </header>

      <div className="flex-1 overflow-y-auto px-5 pb-8">
        <h1 className="gs-title break-words text-[30px] text-foreground">
          {studio.name}
        </h1>
        {studio.neighborhood && (
          <p className="mt-1 text-[13px] font-semibold text-muted-foreground">
            {neighborhoodName(studio.neighborhood)}
          </p>
        )}
        {studio.bio && (
          <p className="mt-2 whitespace-pre-line break-words text-[13px] leading-relaxed text-foreground">
            {studio.bio}
          </p>
        )}
        {fallback && (
          <p className="mt-3 text-[12px] text-muted-foreground">
            {t('copyToShare')}{' '}
            <span className="select-all break-all font-semibold text-foreground">
              {fallback.url}
            </span>
          </p>
        )}

        {entries.length === 0 && (
          <p className="mt-10 text-center text-sm text-muted-foreground">
            {t('empty')}
          </p>
        )}

        {days.map((day) => (
          <section key={day} className="mt-5">
            <h2 className="text-[13px] font-bold text-foreground">
              {formatDateShort(day, language)}
            </h2>
            <ul className="mt-2 space-y-2">
              {shown
                .filter(({ session }) => session.dateIso === day)
                .map(({ listing, session }) => (
                  <li key={session.id}>
                    <ScheduleSessionRow
                      listing={listing}
                      session={session}
                      origin={origin}
                    />
                  </li>
                ))}
            </ul>
          </section>
        ))}

        {shown.length < entries.length && (
          <button
            type="button"
            onClick={() => setWindows((count) => count + 1)}
            className="mt-5 w-full rounded-full border border-border bg-card px-5 py-3 text-sm font-bold text-foreground transition hover:bg-secondary active:scale-95"
          >
            {t('showMore')}
          </button>
        )}
      </div>
    </div>
  );
}
