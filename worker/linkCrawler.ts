export const CRAWLER_TIMEOUT_MS = 4_000;

// facebookexternalhit also covers LINE (line-poker), Messenger and iMessage. No in-app browser sends these, and WhatsApp's must start the string.
const LINK_CRAWLER =
  /facebookexternalhit|Twitterbot|Slackbot-LinkExpanding|Discordbot|TelegramBot|LinkedInBot|^WhatsApp\//i;

// A crawler keeps the first card it gets, so it can wait longer than a person
export function previewWait(
  req: Request,
  personMs: number,
): { crawler: boolean; timeoutMs: number } {
  const crawler = LINK_CRAWLER.test(req.headers.get('user-agent') ?? '');
  return { crawler, timeoutMs: crawler ? CRAWLER_TIMEOUT_MS : personMs };
}
