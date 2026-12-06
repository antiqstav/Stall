/** Normalization helpers used for duplicate detection and search. */

const STOP_WORDS = new Set(["the", "a", "an", "and", "of", "at", "cafe", "café", "restroom", "restrooms", "bathroom", "bathrooms", "toilet", "toilets", "wc"]);

export function normalizeName(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w && !STOP_WORDS.has(w))
    .join(" ")
    .trim();
}

/** Token-overlap similarity between two normalized names (0..1). */
export function nameSimilarity(a: string, b: string): number {
  const ta = new Set(normalizeName(a).split(" ").filter(Boolean));
  const tb = new Set(normalizeName(b).split(" ").filter(Boolean));
  if (ta.size === 0 || tb.size === 0) return 0;
  let shared = 0;
  for (const t of ta) if (tb.has(t)) shared++;
  return shared / Math.max(ta.size, tb.size);
}

export function slugify(input: string): string {
  const s = input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return s || "bathroom";
}

/** Route reference: `<id>-<slug>`. IDs never contain dashes. */
export function bathroomRef(id: string, name: string, label?: string | null): string {
  return `${id}-${slugify(label ? `${name} ${label}` : name)}`;
}

/** Venue route reference: `<id>-<slug>`. */
export function venueRef(id: string, name: string): string {
  return `${id}-${slugify(name)}`;
}

export function idFromRef(ref: string): string {
  return decodeURIComponent(ref).split("-")[0];
}

/** Collapse whitespace and trim user-entered single-line text. */
export function cleanLine(input: string): string {
  return input.replace(/\s+/g, " ").trim();
}

/** Trim multi-line text, normalize newlines, cap blank lines. */
export function cleanMultiline(input: string): string {
  return input.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
