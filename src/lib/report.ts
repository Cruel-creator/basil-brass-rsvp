// Builds the "Final headcount" email body in the exact format from the brief.

import type { EventRow, GuestRow } from "./types";

export const DIETARY_LABELS = [
  "Vegetarian",
  "Vegan",
  "Jain",
  "Eggetarian",
  "Gluten-free",
  "Nut allergy",
  "Dairy-free",
  "Halal",
] as const;

/** Maps free text to a canonical label, or "Other: <text>". */
export function normaliseDietary(raw: string): string | null {
  const s = raw.trim().toLowerCase();
  if (!s || /^(none|no|nothing|n\/a|na|nil|no restrictions?|anything)$/.test(s)) return null;
  if (/non[\s-]?veg/.test(s)) return null; // "non-veg" is not a restriction
  if (/\bjain\b/.test(s)) return "Jain";
  if (/\bvegan\b/.test(s)) return "Vegan";
  if (/eggetarian|egg ?only|veg.*\begg/.test(s)) return "Eggetarian";
  if (/\bveg(etarian|gie|)?\b|pure veg|no meat/.test(s)) return "Vegetarian";
  if (/gluten|coeliac|celiac/.test(s)) return "Gluten-free";
  if (/nut|peanut|almond|cashew/.test(s)) return "Nut allergy";
  if (/dairy|lactose|milk/.test(s)) return "Dairy-free";
  if (/halal/.test(s)) return "Halal";
  const known = DIETARY_LABELS.find((l) => l.toLowerCase() === s);
  if (known) return known;
  const t = raw.trim().slice(0, 60);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Dietary counts for seated people only; at most one entry per seat in a party. */
export function dietaryCounts(guests: GuestRow[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const g of guests) {
    if (g.finalStatus !== "ATTENDING") continue;
    const seats = g.finalCount ?? 1;
    const items = g.dietary.slice(0, seats);
    for (const it of items) {
      const label = normaliseDietary(it.requirement);
      if (!label) continue;
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
  }
  return counts;
}

export function buildFinalReport(event: EventRow, guests: GuestRow[]): string {
  const ordered = [...guests].sort((a, b) => a.rosterOrder - b.rosterOrder);
  const lines = ordered.map((g) => `${g.guestCode} | ${g.finalStatus ?? "NO_REPLY"} | ${g.finalCount ?? 0}`);
  const total = ordered.reduce((s, g) => s + (g.finalStatus === "ATTENDING" ? g.finalCount ?? 0 : 0), 0);

  const counts = dietaryCounts(ordered);
  const known = DIETARY_LABELS.filter((l) => counts.has(l)).map((l) => `${l}: ${counts.get(l)}`);
  const other = [...counts.keys()]
    .filter((k) => !(DIETARY_LABELS as readonly string[]).includes(k))
    .sort()
    .map((k) => `${k}: ${counts.get(k)}`);
  const dietary = [...known, ...other];

  const out = [
    ...lines,
    "",
    `Total headcount: ${total}`,
    "",
    "Dietary requirements:",
    ...(dietary.length ? dietary : ["None"]),
  ];

  const notes = [...event.warnings, ...event.notes];
  if (notes.length) out.push("", "Notes:", ...notes.map((n) => `- ${n}`));
  return out.join("\n");
}
