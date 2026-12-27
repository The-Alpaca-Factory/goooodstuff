import { useEffect, useRef, useState } from 'react';
import type { PromptPayQrConfig } from '../../../shared/types';
import { copyTextAfter } from '../../utils/browserActions';
import { savePromptPayQr } from '../../utils/promptpayQrDownload';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';

// A second tap this soon after an action is the same double tap
const REPEAT_TAP_MS = 500;

export type QrAction = 'save' | 'copy';

interface QrActionsInput {
  qr: PromptPayQrConfig | undefined;
  // A link to the QR image that still works; null when there is none
  imageLink: () => Promise<string | null>;
  slug: string;
  // False when the check found that the Guest must not pay this QR now
  check: () => Promise<boolean>;
  showToast: (message: string) => void;
}

export function useQrActions({
  qr,
  imageLink,
  slug,
  check,
  showToast,
}: QrActionsInput) {
  const { t } = useBookingTranslation();
  const [busy, setBusy] = useState<QrAction | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const busyRef = useRef(false);
  const doneRef = useRef({ save: 0, copy: 0 });
  const timerRef = useRef<number | undefined>(undefined);
  const onPageRef = useRef(true);

  useEffect(() => {
    onPageRef.current = true;
    return () => {
      onPageRef.current = false;
      window.clearTimeout(timerRef.current);
    };
  }, []);

  const onPage = () => onPageRef.current;
  // Also false when the Guest left while the check ran
  const allowed = async () => (await check()) && onPage();

  const run = async (action: QrAction, work: () => Promise<void>) => {
    if (busyRef.current) return;
    if (Date.now() - doneRef.current[action] < REPEAT_TAP_MS) return;
    busyRef.current = true;
    setBusy(action);
    try {
      await work();
    } finally {
      doneRef.current[action] = Date.now();
      busyRef.current = false;
      setBusy(null);
    }
  };

  const saveQr = () =>
    run('save', async () => {
      if (!qr?.qrImageUrl || !(await allowed())) return;
      const link = await imageLink();
      const saved =
        Boolean(link) && (await savePromptPayQr(link!, slug, onPage));
      if (!onPage()) return;
      showToast(saved ? t('pay.qrSaved') : t('pay.qrSaveFailed'));
    });

  const copyId = () =>
    run('copy', async () => {
      if (!qr?.promptPayId || qr.promptPayIdMasked) return;
      // Not awaited first: Safari lets only the tap itself start a clipboard write
      const result = await copyTextAfter(qr.promptPayId, allowed());
      if (result === 'blocked' || !onPage()) return;
      window.clearTimeout(timerRef.current);
      setCopiedId(result === 'copied');
      if (result === 'failed') {
        showToast(t('pay.idCopyFailed'));
        return;
      }
      timerRef.current = window.setTimeout(() => setCopiedId(false), 1800);
      showToast(t('pay.idCopied'));
    });

  return {
    busy,
    copiedId,
    resetCopied: () => setCopiedId(false),
    saveQr: () => void saveQr(),
    copyId: () => void copyId(),
  };
}
