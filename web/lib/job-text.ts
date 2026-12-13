// Helpers for the job text a user pastes (or that we read from a job link).

export const MIN_JOB_TEXT = 80;
export const MAX_JOB_TEXT = 15_000;

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const IGNORED_EMAIL_PARTS = ["noreply", "no-reply", "donotreply", "example.com", ".png", ".jpg"];

/** Collapse spaces and blank lines, and cut very long text. */
export function cleanText(text: string, maxLength = MAX_JOB_TEXT): string {
  const lines = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t ]+/g, " ").trim());
  const joined = lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return joined.slice(0, maxLength);
}

/** Find a "send your CV to ..." address. Most local job ads apply by email. */
export function extractEmail(text: string): string | null {
  for (const match of text.match(EMAIL_RE) ?? []) {
    const email = match.replace(/\.+$/, "").toLowerCase();
    if (!IGNORED_EMAIL_PARTS.some((part) => email.includes(part))) return email;
  }
  return null;
}

/** Turn a job page's HTML into readable text. */
export function htmlToText(html: string): string {
  const withoutHidden = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|head|nav|footer)\b[\s\S]*?<\/\1>/gi, " ");
  const withBreaks = withoutHidden.replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr)\b[^>]*>/gi, "\n");
  const withoutTags = withBreaks.replace(/<[^>]+>/g, " ");
  return cleanText(decodeEntities(withoutTags));
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, code: string) => {
    if (code[0] === "#") {
      const point = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(point) && point > 0 && point < 0x110000 ? String.fromCodePoint(point) : " ";
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? entity;
  });
}
