import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { sendFeedback } from '../../lib/feedbackApi';
import {
  getTurnstileSiteKey,
  loadTurnstile,
  type TurnstileApi,
} from '../../lib/turnstile';
import { detectStandalone } from '../../pwa/installState';
import { useAppActions, useProfileSlice } from '../../store/appStore';
import { hasAnalyticsConsent } from '../../utils/analyticsConsent';
import {
  FEEDBACK_MAX_LENGTH,
  FEEDBACK_MIN_OPEN_MS,
  validateFeedbackMessage,
} from '../../utils/feedbackMessage';

const FAILED = "Couldn't send. Try again.";
const RATE_LIMITED = 'Too many messages, try again in a minute.';
const FOCUSABLE = 'button, textarea, a[href], [tabindex]:not([tabindex="-1"])';

// Managed mode: the widget stays hidden unless the visitor must click, and Send waits for its token.
// Turnstile retries and refreshes by itself; resetting from an error callback loops on a permanent error.
function useTurnstileToken() {
  const containerRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<TurnstileApi | null>(null);
  const widgetRef = useRef<string | null>(null);
  const [token, setToken] = useState('');

  useEffect(() => {
    const siteKey = getTurnstileSiteKey();
    const container = containerRef.current;
    if (!container || !siteKey) return;
    let cancelled = false;
    loadTurnstile()
      .then((api) => {
        if (cancelled) return;
        apiRef.current = api;
        widgetRef.current = api.render(container, {
          sitekey: siteKey,
          appearance: 'interaction-only',
          retry: 'auto',
          'refresh-expired': 'auto',
          callback: setToken,
          'expired-callback': () => setToken(''),
          'error-callback': () => setToken(''),
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (widgetRef.current) apiRef.current?.remove(widgetRef.current);
      widgetRef.current = null;
    };
  }, []);

  // A token works once, so ask for a new one after a failed send
  const refresh = () => {
    setToken('');
    if (widgetRef.current) apiRef.current?.reset(widgetRef.current);
  };

  return { containerRef, token, refresh };
}

export function FeedbackSheet({ onClose }: { onClose: () => void }) {
  const { showToast } = useAppActions();
  const { analyticsConsent } = useProfileSlice();
  const panelRef = useRef<HTMLFormElement>(null);
  const openedAtRef = useRef(performance.now());
  const closedRef = useRef(false);
  const [waited, setWaited] = useState(false);
  const [message, setMessage] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const { containerRef, token, refresh } = useTurnstileToken();
  const ready = Boolean(token) && waited;
  const tooLong = validateFeedbackMessage(message) === 'too_long';

  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), FEEDBACK_MIN_OPEN_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    closedRef.current = false;
    return () => {
      closedRef.current = true;
    };
  }, []);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    panelRef.current?.querySelector<HTMLElement>('textarea')?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !panelRef.current) return;
      const items = [
        ...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE),
      ].filter((el) => !el.hasAttribute('disabled'));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (
        e.shiftKey &&
        (active === first || !panelRef.current.contains(active))
      ) {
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
  }, [onClose]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (sending || !ready || validateFeedbackMessage(message)) return;
    setSending(true);
    setError('');
    const result = await sendFeedback({
      message: message.trim(),
      honeypot,
      openDurationMs: Math.round(performance.now() - openedAtRef.current),
      turnstileToken: token,
      path: window.location.pathname,
      displayMode: detectStandalone() ? 'standalone' : 'browser',
      analyticsConsent: hasAnalyticsConsent(analyticsConsent),
    });
    if (closedRef.current) return;
    if (result === 'sent') {
      showToast('Thanks, we read every message.');
      onClose();
      return;
    }
    refresh();
    setError(result === 'rate_limited' ? RATE_LIMITED : FAILED);
    setSending(false);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex justify-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="feedback-sheet-title"
    >
      <div className="relative flex h-full w-full max-w-md items-end">
        <button
          type="button"
          tabIndex={-1}
          aria-label="Close"
          onClick={onClose}
          className="absolute inset-0 bg-ink/50 backdrop-blur-[2px]"
        />
        <form
          ref={panelRef}
          onSubmit={handleSubmit}
          noValidate
          className="relative z-10 max-h-[90dvh] w-full overflow-y-auto rounded-t-[28px] bg-background px-6 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl"
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Close feedback"
            className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-foreground transition active:scale-95"
          >
            <X size={17} aria-hidden="true" />
          </button>
          <h2
            id="feedback-sheet-title"
            className="gs-title pr-10 text-[26px] text-foreground"
          >
            Something to tell us?
          </h2>
          <label
            htmlFor="feedback-message"
            className="mt-3 block text-[13px] font-semibold text-foreground"
          >
            Something to tell us?
          </label>
          <textarea
            id="feedback-message"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={5}
            aria-invalid={tooLong}
            className="mt-1.5 w-full resize-none rounded-2xl border border-border bg-card p-3.5 text-[15px] text-foreground outline-none focus:border-ink"
          />
          <p
            className={`mt-1 text-right text-[12px] ${tooLong ? 'text-destructive' : 'text-muted-foreground'}`}
          >
            {message.trim().length}/{FEEDBACK_MAX_LENGTH}
          </p>
          <div
            aria-hidden="true"
            className="absolute -left-[9999px] h-0 w-0 overflow-hidden"
          >
            <label>
              Website
              <input
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
              />
            </label>
          </div>
          <div
            ref={containerRef}
            className="mt-2 flex min-h-[65px] w-full items-center justify-center"
          />
          {error && (
            <p
              role="alert"
              className="mt-1 text-[13px] font-semibold text-destructive"
            >
              {error}
            </p>
          )}
          {!token && !error && (
            <p className="mt-1 text-[12px] text-muted-foreground">
              Checking you&apos;re not a bot…
            </p>
          )}
          <p className="mt-2 text-[12px] leading-snug text-muted-foreground">
            Your message goes to our feedback tool. We do not ask for your email
            and cannot reply.
          </p>
          <button
            type="submit"
            disabled={
              sending || !token || validateFeedbackMessage(message) !== null
            }
            className="gs-btn mt-4 w-full bg-ink px-6 text-ink-foreground disabled:opacity-50"
          >
            {sending ? 'SENDING…' : 'SEND'}
          </button>
        </form>
      </div>
    </div>,
    document.body,
  );
}
