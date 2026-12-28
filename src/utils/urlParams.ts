export const MAX_SEED = 0xffffffff;
export const DEFAULT_GREETING = 'Happy New Year';
export const MAX_GREETING_LENGTH = 80;

const STRICT_DIGITS_REGEX = /^\d+$/;

export function sanitizeGreeting(rawGreeting: string | null): string {
  if (typeof rawGreeting !== 'string') {
    return DEFAULT_GREETING;
  }

  const trimmedGreeting = rawGreeting.trim();

  if (!trimmedGreeting) {
    return DEFAULT_GREETING;
  }

  const normalizedGreeting = trimmedGreeting
    .replace(/^['"]+|['"]+$/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g, '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_GREETING_LENGTH)
    .trim();

  return normalizedGreeting || DEFAULT_GREETING;
}

export function getGreetingFromSearch(search: string): string {
  const searchParams = new URLSearchParams(search);
  return sanitizeGreeting(searchParams.get('greeting'));
}

export function parseSeed(raw: string | null): number | null {
  if (raw === null || !STRICT_DIGITS_REGEX.test(raw)) {
    return null;
  }

  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > MAX_SEED) {
    return null;
  }

  return parsed;
}

export function generateRandomSeed(): number {
  return Math.floor(Math.random() * 0x100000000);
}

export function getSeedFromSearch(search: string): number {
  const params = new URLSearchParams(search);
  return parseSeed(params.get('seed')) ?? generateRandomSeed();
}

export function buildShareUrl(
  baseHref: string,
  opts: { greeting: string; seed: number; defaultGreeting: string }
): string {
  const url = new URL(baseHref);
  url.searchParams.set('seed', String(opts.seed));

  const trimmed = opts.greeting.trim();
  if (trimmed && trimmed !== opts.defaultGreeting) {
    url.searchParams.set('greeting', trimmed);
  } else {
    url.searchParams.delete('greeting');
  }

  return url.toString();
}

export function updateUrlParams(opts: {
  seed?: number;
  greeting?: string;
  defaultGreeting: string;
}): void {
  if (typeof window === 'undefined') {
    return;
  }

  const url = new URL(window.location.href);

  if (opts.seed !== undefined) {
    url.searchParams.set('seed', String(opts.seed));
  }

  if (opts.greeting !== undefined) {
    const trimmed = opts.greeting.trim();
    if (trimmed && trimmed !== opts.defaultGreeting) {
      url.searchParams.set('greeting', trimmed);
    } else {
      url.searchParams.delete('greeting');
    }
  }

  window.history.replaceState({}, '', url.toString());
}
