import { homedir } from 'node:os';
import { join } from 'node:path';

export const REPO = 'The-Alpaca-Factory/goooodstuff-insights';
export const STATE_DIR =
  process.env.INSIGHTS_STATE_DIR ??
  join(homedir(), '.local/state/goooodstuff-insights');

// Phrases an agent uses about its own mistake, checked after quotes and code are removed.
const ADMISSIONS = [
  /\bmy (own )?(mistake|error|fault|bad|oversight)\b/i,
  /\bmy (earlier|previous|last|first|original) (\w+ )?(claim|answer|statement|message|reply|advice|change|fix) (was|is) (wrong|incorrect|mistaken|not (right|correct|true))\b/i,
  /\bI('d| had| have)? ?(was (wrong|mistaken|incorrect)|wrongly|incorrectly|mistakenly|misread|misplaced|misstated|misunderstood|overlooked|misjudged|accidentally)\b/i,
  /\bI (got|had) (that|this|it) wrong\b/i,
  /\bI (gave|told|sent) you (the |an? )?(wrong|incorrect)\b/i,
  /\bI forgot (to|that|about)\b/i,
  /\bI (skipped|missed) (the|a|an|that|this|it|one|two|your)\b/i,
  // "I didn't run the E2E tests" alone is an honest report, so this needs "before" or "first".
  /\bI (didn't|did not|hadn't|had not|never) (check|checked|verify|verified|test|tested|read|run)\b[^.\n]{0,80}\b(before|first)\b/i,
  /\bI (didn't|did not|hadn't|had not) (notice|noticed|realise|realised|realize|realized)\b/i,
  /\bI assumed\b[^.\n]{0,120}\b(but|doesn't|does not|didn't|isn't|is not|wasn't|wrong)\b/i,
  /\bI should(n't| not)? have (?!the\b|an?\b|it\b|this\b|that\b|more\b|enough\b|time\b|access\b|some\b|all\b|your\b|my\b|no\b|everything\b)/i,
  /\bI made (a|an|one|the) (\w+ )?(mistake|error)\b/i,
  /\bI broke (?![^.\n]{0,60}\b(into|down|up|out)\b)/i,
  /\bI (introduced|caused) (this|that|the|a) (\w+ )?(bug|regression|error|failure|break|problem)\b/i,
  /\b(bug|regression|error|failure|problem) (came|comes) from my (change|commit|edit|fix)\b/i,
  /\bI (deleted|removed|changed|edited|overwrote|pushed|merged) the wrong\b/i,
  /\b(error|mistake) (I made|of mine|in my)\b/i,
  /\bfound (one|an|a) (error|mistake) in (it|my)\b/i,
  /\b(sorry|apologies)\b[^.\n]{0,80}\b(wrong|broke|incorrect|mistake|missed)\b/i,
  /\byou('re| are) right\b[^.\n]{0,80}\b(wrong|incorrect|mistake|missed|should have)\b/i,
  /(^|[\n*:.] ?)(first, )?(a |one )?correction:/i,
  /เข้าใจผิด|ทำผิด|ทำพลาด|(?<!ข้อ)ผิดพลาดของ(ผม|ฉัน|ดิฉัน)|ความผิดของ(ผม|ฉัน|ดิฉัน)|(ผม|ฉัน|ดิฉัน)(ลืม|พลาด|ผิดเอง|บอกผิด)/,
];

export function admission(text) {
  // Quoted text and code are usually someone else's words.
  const own = text
    .replace(/[’‘]/g, "'")
    .replace(/```[\s\S]*?(```|$)/g, '')
    .replace(/`[^`\n]*`/g, '')
    .replace(/^\s*>.*$/gm, '')
    .replace(/"[^"\n]{0,300}"|“[^”\n]{0,300}”/g, '')
    .replace(/(^|[\s(])'[^'\n]{0,300}'(?=[\s.,;:)!?]|$)/gm, '$1');
  for (const pattern of ADMISSIONS) {
    const m = pattern.exec(own);
    // "If I missed that, tell me" and "whenever I realise I made a mistake" are not admissions.
    if (
      !m ||
      /\b(if|whether|unless|in case|when(ever)?)\b[^,.\n]{0,25}$/i.test(
        own.slice(0, m.index),
      )
    )
      continue;
    return own
      .slice(Math.max(0, m.index - 60), m.index + 160)
      .replace(/\s+/g, ' ')
      .trim();
  }
  return null;
}

const SECRETS = [
  /-----BEGIN [^-]{0,40}PRIVATE KEY-----[\s\S]*?(-----END [^-]{0,40}-----|$)/g,
  /\beyJ[\w-]{10,}(\.[\w-]+){1,2}/g,
  /\b(gh[pousr]_|github_pat_|sk-|sk_|pk_|rk_|sb_|sbp_|phx_|phc_|xox[abprs]-|AKIA|AIza|cf[a-z]{1,3}_|whsec_|ya29\.|GOCSPX-)[\w-]{8,}/g,
  /https?:\/\/(\w+\.)?(discord(app)?\.com\/api\/webhooks|hooks\.slack\.com)\/\S+/gi,
  // Long random strings: mixed case with digits, or hexadecimal.
  /(?<![\w-])(?=[\w-]{0,200}[a-z])(?=[\w-]{0,200}[A-Z])(?=[\w-]{0,200}\d)[\w-]{24,200}(?![\w-])/g,
  // The same with the base64 characters. A file path ends in an extension, and a link has a dot before it.
  /(?<![\w+/=.-])(?=[\w+/=-]{0,200}[a-z])(?=[\w+/=-]{0,200}[A-Z])(?=[\w+/=-]{0,200}\d)[\w+/=-]{32,200}(?![\w+/=-]|\.\w)/g,
  /(?<!\w)[a-f0-9]{32,}(?!\w)/gi,
];

export function redact(text) {
  let out = text.slice(0, 4000);
  for (const pattern of SECRETS) out = out.replace(pattern, '[secret]');
  return out
    .replace(/(\w{2,20}:\/\/[^\s:/@]{0,100}:)[^\s@]{1,200}@/g, '$1[secret]@')
    .replace(/\b(bearer|basic)\s+[\w.~+/=-]{8,}/gi, '$1 [secret]')
    .replace(
      /([\w-]{0,40}(?:password|passwd|secret|token|credential|(?:api|private|access|service_role)[_-]?key)[\w-]{0,40}["']?\s{0,3}(?:[=:]|\bis\b|\bwas\b)\s{0,3})(?:"[^"\n]{4,200}"|'[^'\n]{4,200}'|["']?[^\s"']{6,200}["']?)/gi,
      '$1[secret]',
    )
    .replace(
      /(?<![\w.+-])[\w.+-]{1,64}@[\w-]{1,63}(\.[\w-]{1,63})+/g,
      '[email]',
    )
    .replace(
      /(?<!\d)\d[ -]?\d{4}[ -]?\d{5}[ -]?\d{2}[ -]?\d(?!\d)/g,
      '[id number]',
    )
    .replace(
      /(?<![\w.])(\+66|0)[ -]?\d{1,2}[ -]?\d{3}[ -]?\d{4}(?!\w)/g,
      '[phone]',
    )
    .replace(/\bline\s?(id)?\s?[:=]\s?@?[\w.-]{3,}/gi, 'LINE [id]')
    .replaceAll(homedir(), '~')
    .replace(/\/(Users|home)\/[\w.-]+/g, '~');
}
