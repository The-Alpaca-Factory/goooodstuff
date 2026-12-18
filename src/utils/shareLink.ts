type ClipboardLike = { writeText?: (text: string) => Promise<void> };

export async function copyShareLink(
  url: string,
  clipboard: ClipboardLike | undefined,
): Promise<boolean> {
  if (!clipboard?.writeText) return false;
  try {
    await clipboard.writeText(url);
    return true;
  } catch {
    return false;
  }
}

export function shareLinkMessage(copied: boolean): string {
  return copied
    ? 'Link copied to clipboard'
    : "Couldn't copy the link. Copy it from the address bar.";
}
