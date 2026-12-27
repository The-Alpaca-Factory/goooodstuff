import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { lazyPage } from '../../i18n/lazyPage';
import { useHostDashboardTranslation } from '../../i18n/useHostDashboardTranslation';
import { ScheduleTextView } from './ScheduleTextView';

// Loaded only when the Host asks for an image
const ScheduleImageView = lazyPage(() => import('./ScheduleImageView'));

const FOCUSABLE =
  'button:not(:disabled), input, a[href], [tabindex]:not([tabindex="-1"])';

const TITLES = {
  menu: 'title',
  text: 'textTitle',
  image: 'imageTitle',
} as const;

interface ScheduleShareSheetProps {
  slug: string;
  studioId: string;
  userId: string;
  onShareLink: () => void;
  // Must be stable, or the focus moves on every render
  onClose: () => void;
}

export function ScheduleShareSheet({
  slug,
  studioId,
  userId,
  onShareLink,
  onClose,
}: ScheduleShareSheetProps) {
  const { t } = useHostDashboardTranslation();
  const panelRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [view, setView] = useState<'menu' | 'text' | 'image'>('menu');
  const [editing, setEditing] = useState(false);
  // Set while the style editor is open, which can have changes to lose
  const cancelEditor = useRef<(() => void) | null>(null);
  const requestClose = useCallback(() => {
    if (cancelEditor.current) cancelEditor.current();
    else onClose();
  }, [onClose]);
  const focusTitle = useCallback(() => titleRef.current?.focus(), []);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        requestClose();
        return;
      }
      if (e.key !== 'Tab' || !panelRef.current) return;
      const items = [
        ...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE),
      ];
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      // The title has the focus first, and it is not one of the items
      const outside = !items.includes(active as HTMLElement);
      if (e.shiftKey && (active === first || outside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      previous?.focus?.();
    };
  }, [requestClose]);

  // After the effect above, so it saves the opener before the focus moves in
  useEffect(() => {
    titleRef.current?.focus();
  }, [view, editing]);

  const rows = [
    {
      title: t('scheduleShare.link'),
      hint: t('scheduleShare.linkHint'),
      onClick: () => {
        onShareLink();
        onClose();
      },
    },
    {
      title: t('scheduleShare.text'),
      hint: t('scheduleShare.textHint'),
      onClick: () => setView('text'),
    },
    {
      title: t('scheduleShare.image'),
      hint: t('scheduleShare.imageHint'),
      onClick: () => setView('image'),
    },
  ];

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex justify-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="schedule-share-title"
    >
      <div className="relative flex h-full w-full max-w-md items-end">
        <button
          type="button"
          tabIndex={-1}
          aria-label={t('common:close')}
          onClick={requestClose}
          className="absolute inset-0 bg-ink/50 backdrop-blur-[2px]"
        />
        <div
          ref={panelRef}
          className={`relative z-10 w-full bg-background shadow-2xl ${editing ? 'flex h-dvh flex-col pt-[env(safe-area-inset-top)]' : 'max-h-[90dvh] overflow-y-auto rounded-t-[28px] px-6 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]'}`}
        >
          {!editing && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t('scheduleShare.close')}
              className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-foreground transition active:scale-95"
            >
              <X size={17} aria-hidden="true" />
            </button>
          )}
          <h2
            id="schedule-share-title"
            ref={titleRef}
            tabIndex={-1}
            className={`gs-title text-foreground outline-none ${editing ? 'shrink-0 py-4 text-center text-[24px]' : 'pr-10 text-[26px]'}`}
          >
            {t(`scheduleShare.${editing ? 'customizeTitle' : TITLES[view]}`)}
          </h2>
          {view === 'menu' ? (
            <ul className="mt-4 space-y-2">
              {rows.map((row) => (
                <li key={row.title}>
                  <button
                    type="button"
                    onClick={row.onClick}
                    className="w-full rounded-2xl border border-border bg-card px-4 py-3 text-left transition hover:bg-secondary active:scale-[0.99]"
                  >
                    <span className="block text-[14px] font-bold text-foreground">
                      {row.title}
                    </span>
                    <span className="block text-[12px] text-muted-foreground">
                      {row.hint}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : view === 'text' ? (
            <ScheduleTextView slug={slug} onFocusLost={focusTitle} />
          ) : (
            <Suspense
              fallback={
                <p
                  role="status"
                  className="mt-4 text-[13px] text-muted-foreground"
                >
                  {t('scheduleShare.loading')}
                </p>
              }
            >
              <ScheduleImageView
                slug={slug}
                studioId={studioId}
                userId={userId}
                editing={editing}
                onEditing={setEditing}
                cancelEditor={cancelEditor}
                onFocusLost={focusTitle}
              />
            </Suspense>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
