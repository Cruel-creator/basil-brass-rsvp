// Email copy. Every subject starts with [EVENT_ID] (hard rule from the brief).

import type { EventRow, GuestRow } from "./types";

export const IST = "Asia/Kolkata";

export function fmtIst(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: IST,
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso)) + " IST";
}

const tag = (e: EventRow) => `[${e.eventCode}]`;
const first = (g: GuestRow) => g.name.split(/\s+/)[0] || g.name;
const sign = "\n\nWarm regards,\nBasil & Brass Events";

const QUESTIONS = `Please reply to this email and let us know:
1. Will you be attending?
2. Will you be bringing anyone? If yes, how many people?
3. Do you (or your guests) have any dietary requirements?`;

export interface Mail {
  subject: string;
  body: string;
}

/** Placeholder replaced at send time, because the window starts at the first email actually sent. */
export const CLOSES_AT_TOKEN = "{{CLOSES_AT}}";

export function inviteMail(e: EventRow, g: GuestRow): Mail {
  return {
    subject: `${tag(e)} You're invited: ${e.name}`,
    body:
      `Dear ${first(g)},\n\nWe would be delighted to have you at ${e.name}.\n\n${QUESTIONS}\n\n` +
      `RSVPs close at ${CLOSES_AT_TOKEN}. ` +
      `Just reply in your own words, for example "Yes, I'll come with my wife, she is vegetarian".` +
      `\n\nIf you would rather not receive any more emails about this event, reply "stop".` +
      sign,
  };
}

export function reminderMail(e: EventRow, g: GuestRow, n: number, closesAt: string | null): Mail {
  return {
    subject: `${tag(e)} Reminder${n > 1 ? " " + n : ""}: please RSVP for ${e.name}`,
    body:
      `Dear ${first(g)},\n\nWe haven't heard from you yet about ${e.name}.\n\n${QUESTIONS}\n\n` +
      (closesAt ? `RSVPs close at ${fmtIst(closesAt)}. After that we can't hold a seat for you.` : "") +
      sign,
  };
}

export function clarifyMail(e: EventRow, g: GuestRow, aboutPlusOnes: boolean, closesAt: string | null): Mail {
  const q = aboutPlusOnes
    ? `Thanks for letting us know you're coming! Could you confirm exactly how many people you will bring with you (0, 1, 2...)?`
    : `Thanks for your reply. We weren't completely sure whether you will be attending ${e.name}. Could you reply with a clear "yes" or "no", how many people you will bring (if any), and any dietary requirements?`;
  return {
    subject: `${tag(e)} Quick question about your RSVP`,
    body:
      `Dear ${first(g)},\n\n${q}\n\n` +
      `This is our only follow-up. If we don't get a clear answer` +
      (closesAt ? ` by ${fmtIst(closesAt)}` : "") +
      `, we'll have to count you as not attending.` +
      sign,
  };
}

export function ackMail(e: EventRow, g: GuestRow, closesAt: string | null): Mail {
  const party = 1 + g.plusOnes;
  return {
    subject: `${tag(e)} RSVP received`,
    body:
      `Dear ${first(g)},\n\nThank you! We've noted that you're coming` +
      (g.plusOnes > 0 ? ` with ${g.plusOnes} guest(s) — ${party} seat(s) in total` : "") +
      `.\n\nSeats are confirmed when RSVPs close` +
      (closesAt ? ` at ${fmtIst(closesAt)}` : "") +
      `; we'll email you then. If anything changes, just reply to this email.` +
      sign,
  };
}

export function confirmMail(e: EventRow, g: GuestRow, seats: number): Mail {
  return {
    subject: `${tag(e)} Your seat is confirmed`,
    body: `Dear ${first(g)},\n\nGood news — your place at ${e.name} is confirmed for ${seats} ${seats === 1 ? "person" : "people"}. We look forward to seeing you.${sign}`,
  };
}

export function waitlistMail(e: EventRow, g: GuestRow): Mail {
  return {
    subject: `${tag(e)} You're on the waitlist`,
    body:
      `Dear ${first(g)},\n\nThank you for your RSVP to ${e.name}. Unfortunately the venue is now full, so you are on the WAITLIST and do not currently have a confirmed seat.\n\n` +
      `The host will contact you directly if a seat becomes available. We're sorry for the inconvenience.` +
      sign,
  };
}

export function escalationMail(e: EventRow, g: GuestRow): Mail {
  return {
    subject: `${tag(e)} ESCALATION [${g.guestCode}]`,
    body:
      `VIP guest ${g.guestCode} (${g.name}, ${g.email}) has not replied and the RSVP window for ${e.name} has closed.\n\n` +
      `They are NOT counted in the final headcount. This is your call: contact them directly if you want to hold a seat.\n\n` +
      `Invitation and ${g.remindersSent} reminder(s) were sent.` +
      (g.unreachable ? " Note: their email bounced, so they may never have received the invitation." : ""),
  };
}

export function finalMail(e: EventRow, reportBody: string): Mail {
  return { subject: `${tag(e)} Final headcount`, body: reportBody };
}

export function rejectedSubject(eventCode: string | undefined): string {
  return `[${eventCode || "UNKNOWN-EVENT"}] Upload rejected`;
}

export function rejectedBody(fileName: string, errors: string[], warnings: string[]): string {
  return (
    `Your guest list "${fileName}" was NOT processed and no emails were sent to any guest.\n\n` +
    `Please fix the following and upload again:\n${errors.map((e) => `- ${e}`).join("\n")}` +
    (warnings.length ? `\n\nAlso note:\n${warnings.map((w) => `- ${w}`).join("\n")}` : "")
  );
}
