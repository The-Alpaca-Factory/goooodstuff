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

type SheetKind = 'ios' | 'in-app';

const SHARE_STEP = {
  safari: {
    icon: Share,
    title: 'Tap Share',
    text: 'Tap the Share button at the bottom of Safari. It is a square with an arrow pointing up.',
  },
  other: {
    icon: Share,
    title: 'Tap Share',
    text: 'Tap the Share button in the address bar or the menu of your browser. It is a square with an arrow pointing up.',
  },
};

const IOS_STEPS = [
  null,
  {
    icon: SquarePlus,
    title: 'Tap Add to Home Screen',
    text: 'Scroll down the list and tap Add to Home Screen.',
  },
  {
    icon: Check,
    title: 'Tap Add',
    text: 'Tap Add at the top right. Goooodstuff now sits on your home screen.',
  },
];

const FOCUSABLE = 'button, a[href], input, [tabindex]:not([tabindex="-1"])';

export function InstallSheet({
  kind,
  onClose,
}: {
  kind: SheetKind;
  onClose: () => void;
}) {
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
          aria-label="Close"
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
            aria-label="Close install guide"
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
                Add Goooodstuff to your home screen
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
                        {i + 1}. {title}
                      </span>
                      <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">
                        {text}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
              <p className="mt-3 flex items-center gap-1.5 text-[12px] text-muted-foreground">
                <MoreHorizontal size={14} aria-hidden="true" />
                {safari
                  ? 'Not there? Look under the ... menu, or open this page in Safari.'
                  : 'Not there? Look under the ... menu.'}
              </p>
            </>
          ) : (
            <>
              <h2
                id="install-sheet-title"
                className="gs-title pr-10 text-[26px] text-foreground"
              >
                Open in your browser to install
              </h2>
              <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
                This browser is inside another app, so it cannot add Goooodstuff
                to your home screen. Open the menu of this page and choose Open
                in Safari or Open in Chrome. Or copy the link and paste it in
                your browser.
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
                <span>{copied ? 'LINK COPIED' : 'COPY LINK'}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
