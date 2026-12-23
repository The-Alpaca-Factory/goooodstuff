import { useLocation } from 'react-router-dom';
import { RefreshCw, X } from 'lucide-react';
import { applyServiceWorkerUpdate } from '../pwa/serviceWorker';
import { reloadOnce } from '../pwa/reload';
import {
  dismissUpdate,
  getUpdateNotice,
  isBusyPath,
  useUpdateState,
} from '../pwa/updateState';
import { useTranslation } from 'react-i18next';

// In flow at the top of the shell, so it covers no button; hidden while a reload would lose work.
export function UpdateBanner() {
  const { t } = useTranslation('common');
  const { pathname } = useLocation();
  const state = useUpdateState();
  const notice = getUpdateNotice(state, isBusyPath(pathname));

  return (
    <div role="status" aria-live="polite">
      {notice && (
        <div className="flex shrink-0 items-center gap-2 bg-ink px-4 py-2.5 text-sm text-ink-foreground">
          <RefreshCw size={16} aria-hidden="true" className="shrink-0" />
          <p className="min-w-0 flex-1 font-semibold">
            {notice === 'update' ? t('update.available') : t('update.otherTab')}
          </p>
          <button
            type="button"
            onClick={() =>
              notice === 'update'
                ? applyServiceWorkerUpdate()
                : reloadOnce({ userInitiated: true })
            }
            className="shrink-0 rounded-full bg-brand px-3.5 py-1.5 text-[13px] font-bold text-brand-foreground active:scale-95"
          >
            {t(notice === 'update' ? 'update.update' : 'update.reload')}
          </button>
          {notice === 'update' && (
            <button
              type="button"
              onClick={() => dismissUpdate()}
              aria-label={t('close')}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full active:scale-95"
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
