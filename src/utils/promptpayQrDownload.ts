import { triggerDownload } from './browserActions';
import { qrDataUrlToBlob } from './promptpayQrFile';

export async function savePromptPayQr(
  qrImageUrl: string,
  slug: string,
  // The fetch takes a moment, and the Guest may have left
  stillWanted: () => boolean = () => true,
): Promise<boolean> {
  try {
    const parsed = qrDataUrlToBlob(qrImageUrl);
    if (parsed) {
      const url = URL.createObjectURL(parsed.blob);
      triggerDownload(url, `promptpay-${slug}.${parsed.ext}`);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      return true;
    }
    const response = await fetch(qrImageUrl);
    if (!response.ok) return false;
    const blob = await response.blob();
    if (!stillWanted()) return false;
    const url = URL.createObjectURL(blob);
    const ext = blob.type === 'image/png' ? 'png' : 'jpg';
    triggerDownload(url, `promptpay-${slug}.${ext}`);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}
