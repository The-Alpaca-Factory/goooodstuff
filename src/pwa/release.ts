// The build's release ID (the commit SHA on a deploy), shortened to read on a phone
export function getReleaseId(): string {
  const id = (
    import.meta.env.VITE_POSTHOG_RELEASE as string | undefined
  )?.trim();
  return id ? id.slice(0, 7) : 'dev';
}
