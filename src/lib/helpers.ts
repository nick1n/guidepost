export function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function clamp(min: number, value: number, max: number) {
  return Math.max(min, Math.min(value, max));
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export function formatCount(count: number, singular: string, plural?: string) {
  return `${count} ${pluralize(count, singular, plural)}`;
}

export function identity<T>(value: T): T {
  return value;
}

export function joinIds(...ids: (string | false | null | undefined)[]) {
  return ids.filter(Boolean).join(" ") || undefined;
}

export function normalizeSearch(text: string) {
  return text.trim().toLowerCase();
}

export function normalizeWhitespace(text: string) {
  return text.trim().replace(/\s+/gu, " ");
}

export function pluralize(count: number, singular: string, plural = `${singular}s`) {
  return count === 1 ? singular : plural;
}

export function shuffle<T>(list: T[]) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
}

export function unique<T>(values: Iterable<T>) {
  return [...new Set(values)];
}

export function utcToday() {
  return new Date().toISOString().slice(0, 10);
}
