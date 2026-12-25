// The browser hides every detail of an error in a script from another origin. All app scripts are same-origin,
// so this comes from an extension or an injected script, and there is nothing in it to act on (#764).
const OPAQUE_MESSAGE = /^Script error\.?$/;

// Returns null for an error that must not be reported
export function errorToReport(
  event: Pick<ErrorEvent, 'error' | 'message' | 'filename'>,
): unknown {
  if (event.error) return event.error;
  if (!event.filename && OPAQUE_MESSAGE.test(event.message)) return null;
  return event.message;
}
