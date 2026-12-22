export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Clipboard API can reject without a user gesture or on insecure origins
    }
  }

  let textarea: HTMLTextAreaElement | null = null;
  let appended = false;
  try {
    textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    appended = true;
    textarea.focus();
    textarea.select();
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    // Remove even if execCommand throws, so no stray textarea stays in the DOM
    if (appended && textarea) document.body.removeChild(textarea);
  }
}

// Safari refuses a clipboard write that starts after a wait, so the write starts now and takes the text later
export async function copyTextAfter(
  text: string,
  allowed: Promise<boolean>,
): Promise<'copied' | 'failed' | 'blocked'> {
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    const data = allowed.then((ok) => {
      if (!ok) throw new Error('blocked');
      return new Blob([text], { type: 'text/plain' });
    });
    // The write may fail before it reads the data
    data.catch(() => {});
    try {
      await navigator.clipboard.write([
        new ClipboardItem({ 'text/plain': data }),
      ]);
      return 'copied';
    } catch {
      // Blocked, or a browser that cannot write this way
    }
  }
  if (!(await allowed)) return 'blocked';
  return (await copyTextToClipboard(text)) ? 'copied' : 'failed';
}

export function triggerDownload(href: string, filename: string): void {
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
