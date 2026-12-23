import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Copy,
  MoreHorizontal,
  Share,
  SquarePlus,
  X,
} from 'lucide-react';
import { isIosSafari } from '../../pwa/installPlatform';
import { copyTextToClipboard } from '../../utils/browserActions';
import { useInstallTranslation } from '../../i18n/useInstallTranslation';

type SheetKind = 'ios' | 'in-app';

const SHARE_STEP = {
  safari: { icon: Share, title: 'shareTitle', text: 'shareSafari' },
  other: { icon: Share, title: 'shareTitle', text: 'shareOther' },
} as const;

const IOS_STEPS = [
  null,
  { icon: SquarePlus, title: 'addHomeTitle', text: 'addHomeText' },
  { icon: Check, title: 'addTitle', text: 'addText' },
] as const;

const FOCUSABLE = 'button, a[href], input, [tabindex]:not([tabindex="-1"])';

export function InstallSheet({
  kind,
  onClose,
}: {
  kind: SheetKind;
  onClose: () => void;
}) {
  const { t } = useInstallTranslation();
  const panelRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);
  const safari = isIosSafari({
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints,
  });
  const iosSteps = IOS_STEPS.map(
    (step) => step ?? (safari ? SHARE_STEP.safari : SHARE_STEP.other),
  );

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    panelRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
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

  const copyLink = async () => {
    setCopied(await copyTextToClipboard(window.location.href));
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex justify-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-sheet-title"
    >
      <div className="relative flex h-full w-full max-w-md items-end">
        <button
          type="button"
          tabIndex={-1}
          aria-label={t('common:close')}
          onClick={onClose}
          className="absolute inset-0 bg-ink/50 backdrop-blur-[2px]"
        />
        <div
          ref={panelRef}
          className="relative z-10 max-h-[90dvh] w-full overflow-y-auto rounded-t-[28px] bg-background px-6 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl"
        >
          <button
            type="button"
            onClick={onClose}
            aria-label={t('closeGuide')}
            className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-foreground transition active:scale-95"
          >
            <X size={17} aria-hidden="true" />
          </button>
          {kind === 'ios' ? (
            <>
              <h2
                id="install-sheet-title"
                className="gs-title pr-10 text-[26px] text-foreground"
              >
                {t('guideTitle')}
              </h2>
              <ol className="mt-4 space-y-3">
                {iosSteps.map(({ icon: Icon, title, text }, i) => (
                  <li
                    key={title}
                    className="flex items-start gap-3 rounded-2xl border border-border bg-card p-3.5"
                  >
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-secondary text-foreground">
                      <Icon size={22} aria-hidden="true" />
                    </span>
                    <span>
                      <span className="block text-[14px] font-bold text-foreground">
                        {i + 1}. {t(title)}
                      </span>
                      <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">
                        {t(text)}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
              <p className="mt-3 flex items-center gap-1.5 text-[12px] text-muted-foreground">
                <MoreHorizontal size={14} aria-hidden="true" />
                {t(safari ? 'notThereSafari' : 'notThere')}
              </p>
            </>
          ) : (
            <>
              <h2
                id="install-sheet-title"
                className="gs-title pr-10 text-[26px] text-foreground"
              >
                {t('inAppTitle')}
              </h2>
              <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
                {t('inAppBody')}
              </p>
              <button
                type="button"
                onClick={copyLink}
                className="gs-btn mt-4 w-full gap-2 bg-ink px-6 text-ink-foreground"
              >
                {copied ? (
                  <Check size={16} aria-hidden="true" />
                ) : (
                  <Copy size={16} aria-hidden="true" />
                )}
                <span>{t(copied ? 'copied' : 'copy')}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
