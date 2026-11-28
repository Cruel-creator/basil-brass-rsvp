// Rule-based reply parser. Used when the LLM is unavailable or fails, and as a
// safety net. When unsure it says "unclear", which triggers a clarifying email.

import type { DietaryItem, ParsedReply } from "./types";

const WORD_NUM: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, a: 1, an: 1,
};

const OPT_OUT = /\b(unsubscribe|stop (emailing|e-mailing|sending|messaging|contacting)|leave me alone|(don't|do not|dont) (email|e-mail|contact|message) me|remove me|no more (emails|mails|reminders)|stop the (emails|reminders))\b/i;

const NO = /\b(can'?t (make it|come|attend|join)|cannot (make it|come|attend|join)|won'?t be (able|coming|attending|there)|will not (be )?(attend|come|coming|able)|not (be )?(coming|attending|able to (make|come|attend))|unable to (attend|come|make|join)|(have|need) to (decline|skip|miss)|i decline|declin(e|ing)|regret(fully)?|count me out|i'?ll (have to )?(pass|skip)|no,? (sorry|thanks|thank you)|^\s*no\b|nahi aa|nahin aa|nahi aa paunga|nahi aa paungi)\b/i;

const MAYBE = /\b(maybe|may be|not sure|unsure|let me check|will (check|confirm|let you know)|i'?ll (check|confirm|let you know)|might|possibly|tentative|probably|depends|can'?t (say|confirm) yet|50.?50|shayad|dekhta hoon|dekhti hoon)\b/i;

const YES = /\b(yes|yep|yeah|yup|sure|definitely|absolutely|count me in|will bring|i'?ll bring|we'?ll bring|bringing|we'?ll be there|we will (come|attend)|i'?ll be there|will be there|will (attend|come|join)|i'?m (in|coming)|coming|attending|see you|looking forward|happy to (join|attend|come)|confirm(ed)?|haan|haa|aa raha|aa rahi|aaunga|aaungi)\b/i;

const MAYBE_BRING = /\b(might|may|maybe|possibly|perhaps|not sure (if|whether)( i'?ll| i will)?) (bring|come with|be bringing|get)\b/i;

const RELATION = /\b(wife|husband|spouse|partner|fianc[eé]e?|girlfriend|boyfriend|mother|father|mom|mum|dad|son|daughter|colleague|friend|sister|brother|plus ?one|\+1)\b/gi;

function countPlusOnes(text: string): { n: number | null; ambiguous: boolean } {
  const t = text.toLowerCase();
  if (MAYBE_BRING.test(t)) return { n: null, ambiguous: true };
  if (/\b(alone|just me|only me|by myself|on my own|no plus|no guests?|without (a )?(guest|plus))\b/.test(t))
    return { n: 0, ambiguous: false };

  // "+2", "plus 2", "bringing 2", "bringing two people", "two kids"
  const explicit =
    t.match(/(?:\+|plus\s*)(\d{1,2})\b/) ||
    t.match(/\bbring(?:ing)?\s+(\d{1,2}|one|two|three|four|five|six)\b/) ||
    t.match(/\b(\d{1,2}|two|three|four|five|six)\s+(?:kids|children|people|guests|friends|colleagues|others|more)\b/);
  if (explicit) {
    const raw = explicit[1];
    const n = /^\d+$/.test(raw) ? Number(raw) : WORD_NUM[raw];
    if (n !== undefined) return { n, ambiguous: false };
  }
  if (/\b(someone|somebody|a guest|a friend or two|a few)\b/.test(t) && /\bbring/.test(t))
    return { n: null, ambiguous: true };

  const rel = t.match(RELATION);
  if (rel) return { n: new Set(rel.map((r) => r.replace(/\s/g, ""))).size, ambiguous: false };
  if (/\b(we|us|both of us|the two of us)\b/.test(t) && /\b(com|attend|be there|join)/.test(t))
    return { n: 1, ambiguous: false };
  return { n: 0, ambiguous: false };
}

const DIET_PATTERNS: [RegExp, string][] = [
  [/\bjain\b/i, "Jain"],
  [/\bvegan\b/i, "Vegan"],
  [/\beggetarian\b/i, "Eggetarian"],
  [/\b(vegetarian|veggie|pure veg|veg only|only veg)\b/i, "Vegetarian"],
  [/\b(gluten|coeliac|celiac)\b/i, "Gluten-free"],
  [/\b(nut|peanut|tree nut)s? allerg/i, "Nut allergy"],
  [/\b(lactose|dairy)\b/i, "Dairy-free"],
  [/\bhalal\b/i, "Halal"],
];

function findDietary(text: string): DietaryItem[] {
  const t = text.replace(/non[\s-]?veg(etarian)?/gi, "");
  const items: DietaryItem[] = [];
  for (const [re, label] of DIET_PATTERNS) if (re.test(t)) items.push({ who: "guest", requirement: label });
  return items;
}

export function parseWithKeywords(rawText: string): ParsedReply {
  const text = rawText.trim();
  const optOut = OPT_OUT.test(text);
  const isNo = NO.test(text);
  const isMaybe = MAYBE.test(text.replace(MAYBE_BRING, ""));
  // "not coming" must not count as "coming": remove the negative phrases first.
  const isYes = YES.test(text.replace(new RegExp(NO.source, "gi"), " "));
  const plus = countPlusOnes(text);
  const dietary = findDietary(text);

  let intent: ParsedReply["intent"];
  let confidence: number;
  if (isNo && isYes) {
    // Mixed signals ("yes, but my wife can't come") — ask rather than guess.
    intent = "unclear";
    confidence = 0.4;
  } else if (isNo) {
    intent = "no";
    confidence = 0.85;
  } else if (isMaybe) {
    intent = "maybe";
    confidence = 0.8;
  } else if (isYes && !isNo) {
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

  return {
    intent,
    plusOnes: intent === "yes" ? plus.n : 0,
    plusOnesAmbiguous: intent === "yes" ? plus.ambiguous : false,
    dietary: intent === "yes" ? dietary : [],
    optOut,
    confidence,
    source: "keywords",
  };
}
