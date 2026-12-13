import type { PromptPayQrConfig, PromptPayTarget } from '../types';

function sanitizePromptPayTarget(raw: unknown): PromptPayTarget | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const { type, target } = raw as Partial<PromptPayTarget>;
  const types = ['phone', 'national_id', 'ewallet', 'biller'];
  if (typeof type !== 'string' || !types.includes(type)) return undefined;
  if (typeof target !== 'string' || !target.trim()) return undefined;
  return { type: type as PromptPayTarget['type'], target: target.trim() };
}

export function sanitizePromptPayQr(
  raw: unknown,
): PromptPayQrConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const candidate = raw as Partial<PromptPayQrConfig>;
  const qrImageUrl =
    typeof candidate.qrImageUrl === 'string' ? candidate.qrImageUrl.trim() : '';
  if (!qrImageUrl) return undefined;
  const accountName =
    typeof candidate.accountName === 'string' && candidate.accountName.trim()
      ? candidate.accountName.trim()
      : undefined;
  const promptPayId =
    typeof candidate.promptPayId === 'string' && candidate.promptPayId.trim()
      ? candidate.promptPayId.trim()
      : undefined;
  const promptPayTarget = sanitizePromptPayTarget(candidate.promptPayTarget);
  return {
    qrImageUrl,
    ...(accountName ? { accountName } : {}),
    ...(promptPayId ? { promptPayId } : {}),
    ...(promptPayTarget ? { promptPayTarget } : {}),
  };
}
