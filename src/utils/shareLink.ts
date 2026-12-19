export type ShareResult = 'shared' | 'copied' | 'closed' | 'failed';

type ShareEnv = {
  share?: (data: { title: string; url: string }) => Promise<void>;
  clipboard?: { writeText?: (text: string) => Promise<void> };
};

export function buildShareUrl(
  appPath: string,
  origin: string,
  basePath: string,
): string {
  const base = basePath.replace(/\/+$/, '');
  return `${origin}${base}${appPath.startsWith('/') ? appPath : `/${appPath}`}`;
}

export async function shareLink(
  title: string,
  url: string,
  env: ShareEnv,
): Promise<ShareResult> {
  if (env.share) {
    try {
      await env.share({ title, url });
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return 'closed';
      }
    }
  }
  if (!env.clipboard?.writeText) return 'failed';
  try {
    await env.clipboard.writeText(url);
    return 'copied';
  } catch {
    return 'failed';
  }
}
