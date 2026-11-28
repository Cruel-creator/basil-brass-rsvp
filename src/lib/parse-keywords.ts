// Rule-based reply parser. Used when the LLM is unavailable or fails, and as a
// safety net. When unsure it says "unclear", which triggers a clarifying email.
//
// Understands two styles:
//  1. The fill-in form from the invite ("Attending: Yes / Guests I'm bringing: 2 / Dietary requirements: ...")
//  2. Free text ("Yes, I'll come with my wife and two kids, my son is allergic to nuts")

import type { DietaryItem, ParsedReply } from "./types";

const WORD_NUM: Record<string, number> = {
  zero: 0, none: 0, no: 0, one: 1, a: 1, an: 1, two: 2, three: 3, four: 4, five: 5, six: 6,
  seven: 7, eight: 8, nine: 9, ten: 10,
};
const NUM = "(\\d{1,2}|zero|one|two|three|four|five|six|seven|eight|nine|ten)";
const toNum = (raw: string): number | undefined => (/^\d+$/.test(raw) ? Number(raw) : WORD_NUM[raw.toLowerCase()]);

const OPT_OUT = /\b(unsubscribe|stop (emailing|e-mailing|sending|messaging|contacting)|leave me alone|(don't|do not|dont) (email|e-mail|contact|message) me|remove me|no more (emails|mails|reminders)|stop the (emails|reminders))\b|^\s*stop\s*[.!]?\s*$/i;

const NO = /\b(can'?t (make it|come|attend|join)|cannot (make it|come|attend|join)|won'?t be (able|coming|attending|there)|will not (be )?(attend|come|coming|able)|not (be )?(coming|attending|able to (make|come|attend))|unable to (attend|come|make|join)|(have|need) to (decline|skip|miss)|i decline|declin(e|ing)|regret(fully)?|count me out|i'?ll (have to )?(pass|skip)|no,? (sorry|thanks|thank you)|^\s*no\b|nahi aa|nahin aa|nahi aa paunga|nahi aa paungi)\b/i;

const MAYBE = /\b(maybe|may be|not sure|unsure|let me check|will (check|confirm|let you know)|i'?ll (check|confirm|let you know)|might|possibly|tentative|probably|depends|can'?t (say|confirm) yet|50.?50|shayad|dekhta hoon|dekhti hoon)\b/i;

const YES = /\b(yes|yep|yeah|yup|sure|definitely|absolutely|count me in|will bring|i'?ll bring|we'?ll bring|bringing|we'?ll be there|we will (come|attend)|i'?ll be there|will be there|will (attend|come|join|be attending)|i'?m (in|coming)|coming|attending|see you|looking forward|happy to (join|attend|come)|confirm(ed)?|haan|haa|aa raha|aa rahi|aaunga|aaungi)\b/i;

const MAYBE_BRING = /\b(might|may|maybe|possibly|perhaps|not sure (if|whether)( i'?ll| i will)?) (bring|come with|be bringing|get)\b/i;

/** Singular companions: each one mentioned is one extra seat. */
const SINGLE = /\b(wife|husband|spouse|partner|fianc[eé]e?|girlfriend|boyfriend|mother|father|mom|mum|dad|son|daughter|sister|brother|colleague|friend|boss|assistant|plus ?one)\b|\+1\b/gi;
/** Counted groups: "two kids", "3 children", "two of my friends". */
const GROUP = new RegExp(`\\b${NUM}\\s+(?:of (?:my|our)\\s+)?(kids?|child|children|sons|daughters|friends|colleagues|cousins|family members|parents)\\b`, "gi");
/** Generic counts, only used when no specific companions are named. */
const GENERIC = new RegExp(`(?:\\+|plus\\s*|\\bbring(?:ing)?\\s+)${NUM}\\b|\\b${NUM}\\s+(?:guests|people|persons|others|more)\\b`, "i");
/** Totals that include the guest: "party of 4", "4 of us", "we are 3". */
const TOTAL = new RegExp(`\\b(?:party of|table for|total of|we are|we're|altogether|in total)\\s+${NUM}\\b|\\b${NUM}\\s+of us\\b`, "i");

interface PlusOnes {
  n: number | null;
  ambiguous: boolean;
  mentioned: boolean;
}

export function countPlusOnes(text: string): PlusOnes {
  const t = text.toLowerCase();
  if (MAYBE_BRING.test(t)) return { n: null, ambiguous: true, mentioned: false };
  if (/\b(alone|just me|only me|by myself|on my own|no plus|no guests?|without (a )?(guest|plus))\b/.test(t))
    return { n: 0, ambiguous: false, mentioned: true };

  // Named companions win: "my wife and two kids" = 1 + 2.
  let named = 0;
  let found = false;
  for (const m of t.matchAll(GROUP)) {
    const n = toNum(m[1]);
    if (n !== undefined) {
      named += n;
      found = true;
    }
  }
  const singles = t.match(SINGLE);
  if (singles) {
    // "my wife ... my wife is allergic to sugar" is still one wife.
    named += new Set(singles.map((s) => s.replace(/\s/g, ""))).size;
    found = true;
  }
  if (!found && /\bmy (kids|children|family|friends|colleagues|parents)\b/.test(t)) {
    return { n: null, ambiguous: true, mentioned: false }; // "with my kids": how many?
  }
  if (found) return { n: named, ambiguous: false, mentioned: true };

  const total = t.match(TOTAL);
  if (total) {
    const n = toNum(total[1] ?? total[2]);
    if (n !== undefined && n >= 1) return { n: n - 1, ambiguous: false, mentioned: true };
  }
  const generic = t.match(GENERIC);
  if (generic) {
    const n = toNum(generic[1] ?? generic[2]);
    if (n !== undefined) return { n, ambiguous: false, mentioned: true };
  }
  if (/\b(someone|somebody|a guest|a few|some people)\b/.test(t) && /\bbring/.test(t))
    return { n: null, ambiguous: true, mentioned: false };
  if (/\b(we|us|both of us|the two of us)\b/.test(t) && /\b(com|attend|be there|join)/.test(t))
    return { n: 1, ambiguous: false, mentioned: true };
  return { n: 0, ambiguous: false, mentioned: false };
}

const DIET_PATTERNS: [RegExp, string][] = [
  [/\bjain\b/i, "Jain"],
  [/\bvegan\b/i, "Vegan"],
  [/\beggetarian\b/i, "Eggetarian"],
  [/\b(vegetarian|veggie|pure veg|veg only|only veg)\b/i, "Vegetarian"],
  [/\b(gluten|coeliac|celiac)\b/i, "Gluten-free"],
  [/\b(lactose|dairy)\b/i, "Dairy-free"],
  [/\bhalal\b/i, "Halal"],
  [/\bdiabetic\b/i, "Diabetic"],
];

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function allergyLabel(raw: string): string | null {
  const s = raw.trim().replace(/^(to|of|the|any)\s+/i, "").replace(/\s+/g, " ");
  if (!s || s.length > 40) return null;
  if (/^(tree )?nuts?$|^peanuts?$|^cashews?$|^almonds?$/i.test(s)) return "Nut allergy";
  if (/^(dairy|milk|lactose)$/i.test(s)) return "Dairy-free";
  if (/^gluten|^wheat$/i.test(s)) return "Gluten-free";
  return `${cap(s.replace(/s$/i, ""))} allergy`;
}

export function findDietary(text: string): DietaryItem[] {
  const t = text.replace(/non[\s-]?veg(etarian)?/gi, "");
  const labels: string[] = [];
  for (const [re, label] of DIET_PATTERNS) if (re.test(t)) labels.push(label);

  // "allergic to nuts and olives", "allergy to shellfish"
  for (const m of t.matchAll(/\ballerg(?:ic|y|ies)\s+to\s+([a-z ,&-]+?)(?=[.;!\n]|$|\s+but\b|\s+and\s+(?:my|i|we|he|she|they|his|her)\b)/gi)) {
    for (const part of m[1].split(/\s*(?:,|&|\band\b)\s*/i)) {
      const l = allergyLabel(part);
      if (l) labels.push(l);
    }
  }
  // "nut allergy", "shellfish allergy"
  for (const m of t.matchAll(/\b([a-z]+)\s+allerg(?:y|ies)\b/gi)) {
    if (/^(an?|any|no|food|severe|mild|my|his|her|their)$/i.test(m[1])) continue;
    const l = allergyLabel(m[1]);
    if (l) labels.push(l);
  }
  return [...new Set(labels)].map((requirement) => ({ who: "guest" as const, requirement }));
}

/** Reads the fill-in form ("Attending: Yes", "Guests I'm bringing: 2", "Dietary requirements: ..."). */
function parseForm(text: string): Partial<ParsedReply> | null {
  const line = (re: RegExp) => text.match(re)?.[1]?.trim();
  // Allow a prefix such as "Correction - Guests I'm bringing: 2".
  const attending = line(/^[^\n:]*?\battending\s*:\s*(.+)$/im);
  const guests = line(/^[^\n:]*?\bguests?\b[^:\n]*:\s*(.+)$/im);
  const diet = line(/^[^\n:]*?\bdietary\b[^:\n]*:\s*(.+)$/im);
  if (attending === undefined && guests === undefined && diet === undefined) return null;

  const out: Partial<ParsedReply> = {};
  if (attending !== undefined) {
    if (/^(yes|y|yeah|yep|sure|definitely)\b/i.test(attending)) out.intent = "yes";
    else if (/^(no|n|nope|not)\b/i.test(attending)) out.intent = "no";
    else if (/^(maybe|not sure|tbc|tentative)/i.test(attending)) out.intent = "maybe";
  }
  if (guests !== undefined) {
    const num = guests.match(new RegExp(`^${NUM}\\b`, "i"));
    const n = num ? toNum(num[1]) : /^(none|nil|nobody|no one|-)\b/i.test(guests) ? 0 : undefined;
    if (n !== undefined) {
      out.plusOnes = n;
      out.plusOnesMentioned = true;
      out.plusOnesAmbiguous = false;
    } else {
      const free = countPlusOnes(guests);
      out.plusOnes = free.n;
      out.plusOnesMentioned = free.mentioned;
      out.plusOnesAmbiguous = free.ambiguous;
    }
  }
  if (diet !== undefined) {
    const none = /^(none|no|nil|nothing|n\/a|na|-|no restrictions?|nothing special)\.?$/i.test(diet);
    out.dietary = none ? [] : findDietary(diet);
    if (!none && out.dietary.length === 0) {
      out.dietary = [{ who: "guest", requirement: cap(diet.slice(0, 60)) }];
    }
  }
  return out;
}

export function parseWithKeywords(rawText: string): ParsedReply {
  const text = rawText.trim();
  const optOut = OPT_OUT.test(text);
  const form = parseForm(text);

  const isNo = NO.test(text);
  const isMaybe = MAYBE.test(text.replace(MAYBE_BRING, ""));
  // "not coming" must not count as "coming": remove the negative phrases first.
  const isYes = YES.test(text.replace(new RegExp(NO.source, "gi"), " "));
  const plus = countPlusOnes(text);
  const dietary = findDietary(text);

  let intent: ParsedReply["intent"];
  let confidence: number;
  if (form?.intent) {
    intent = form.intent;
    confidence = 0.95;
  } else if (isNo && isYes) {
    // Mixed signals ("yes, but my wife can't come"): ask rather than guess.
    intent = "unclear";
    confidence = 0.4;
  } else if (isNo) {
    intent = "no";
    confidence = 0.85;
  } else if (isMaybe) {
    intent = "maybe";
    confidence = 0.8;
  } else if (isYes) {
    intent = "yes";
    confidence = 0.8;
  } else if (optOut) {
    // "Please stop emailing me" with no attendance signal: treated as not attending.
    intent = "no";
    confidence = 0.75;
  } else {
    intent = "unclear";
    confidence = 0.3;
  }

  const plusOnes = form && form.plusOnes !== undefined ? form.plusOnes : plus.n;
  return {
    intent,
    plusOnes: intent === "no" ? 0 : plusOnes,
    plusOnesAmbiguous: intent === "no" ? false : form?.plusOnesAmbiguous ?? plus.ambiguous,
    plusOnesMentioned: intent === "no" ? false : form?.plusOnesMentioned ?? plus.mentioned,
    dietary: intent === "no" ? [] : form?.dietary ?? dietary,
    optOut,
    confidence,
    source: "keywords",
  };
}
