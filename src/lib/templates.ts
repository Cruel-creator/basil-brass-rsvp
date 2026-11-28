// Email copy. Every subject starts with [EVENT_ID] (hard rule from the brief).
//
// All guest emails share ONE subject and are sent as replies (In-Reply-To /
// References), so the whole conversation stays in a single thread in the
// guest's inbox. Host emails (Final headcount, ESCALATION) have their own subjects.

import type { DietaryItem, EventRow, GuestRow } from "./types";

export const IST = "Asia/Kolkata";

export function fmtIst(iso: string | null): string {
  if (!iso) return "—";
  return (
    new Intl.DateTimeFormat("en-IN", {
      timeZone: IST,
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(iso)) + " IST"
  );
}

const tag = (e: EventRow) => `[${e.eventCode}]`;
const first = (g: GuestRow) => g.name.split(/\s+/)[0] || g.name;
const sign = "\n\nWarm regards,\nBasil & Brass Events";

/** The single subject used for every email in a guest's thread. */
export const guestSubject = (e: EventRow) => `${tag(e)} Invitation: ${e.name}`;

/** Placeholder replaced at send time, because the window starts at the first email actually sent. */
export const CLOSES_AT_TOKEN = "{{CLOSES_AT}}";

const REPLY_FORM = `Attending: Yes / No
Guests I'm bringing (not counting me): 0
Dietary requirements (me and my guests): None`;

export interface Mail {
  subject: string;
  body: string;
}

function dietaryLines(items: DietaryItem[]): string {
  if (!items.length) return "None";
  // Only label requirements we know belong to a companion; the keyword parser can't tell who.
  return items.map((d) => `${d.requirement}${d.who === "plus_one" ? " (one of your guests)" : ""}`).join("; ");
}

/** "Here is what we understood" block, so a guest can spot and correct mistakes. */
function summary(g: GuestRow): string {
  const party = 1 + g.plusOnes;
  return (
    `  Attending: Yes\n` +
    `  Guests you're bringing: ${g.plusOnes}${g.plusOnesAssumed ? " (you didn't say, so we assumed none)" : ""}\n` +
    `  Seats needed: ${party}\n` +
    `  Dietary requirements: ${dietaryLines(g.dietary)}`
  );
}

export function inviteMail(e: EventRow, g: GuestRow): Mail {
  return {
    subject: guestSubject(e),
    body:
      `Dear ${first(g)},\n\n` +
      `You're warmly invited to ${e.name}.\n\n` +
      `To help us plan seating and the menu, please reply to this email by ${CLOSES_AT_TOKEN}. ` +
      `The quickest way is to fill in these three lines:\n\n` +
      `${REPLY_FORM}\n\n` +
      `For example:\n` +
      `  Attending: Yes\n` +
      `  Guests I'm bringing: 2 (my wife and my son)\n` +
      `  Dietary requirements: I'm vegetarian, my son has a nut allergy\n\n` +
      `You can also just write back in your own words.\n\n` +
      `Seats are limited and are confirmed when RSVPs close. ` +
      `If you'd prefer not to receive any more emails about this event, reply "stop".` +
      sign,
  };
}

export function reminderMail(e: EventRow, g: GuestRow, n: number, closesAt: string | null): Mail {
  const which = n >= 2 ? "This is our last reminder." : "We'll send at most one more reminder.";
  return {
    subject: guestSubject(e),
    body:
      `REMINDER ${Math.min(n, 2)} OF 2\n\n` +
      `Dear ${first(g)},\n\n` +
      `A gentle reminder: we haven't received your RSVP for ${e.name} yet` +
      (closesAt ? `, and RSVPs close at ${fmtIst(closesAt)}` : "") +
      `. ${which}\n\n` +
      `Just reply to this email with:\n\n${REPLY_FORM}\n\n` +
      `If you replied in the last few minutes, our emails crossed. No need to reply again; ` +
      `you'll get a confirmation of what we noted shortly.` +
      sign,
  };
}

export function clarifyMail(e: EventRow, g: GuestRow, aboutPlusOnes: boolean, closesAt: string | null): Mail {
  const body = aboutPlusOnes
    ? `Thank you, we're glad you can come to ${e.name}! We just couldn't tell how many people you'll bring.\n\n` +
      `Could you reply with the exact number (not counting yourself), for example:\n\n` +
      `  Guests I'm bringing: 1\n\n` +
      `If they have dietary requirements, please add them too.`
    : `Thank you for your reply. We weren't sure whether you'll be attending ${e.name}.\n\n` +
      `Could you reply with:\n\n${REPLY_FORM}`;
  return {
    subject: guestSubject(e),
    body:
      `Dear ${first(g)},\n\n${body}\n\n` +
      `This is our only follow-up question. If we don't get a clear answer` +
      (closesAt ? ` by ${fmtIst(closesAt)}` : "") +
      `, we'll have to count you as not attending.` +
      sign,
  };
}

export function ackMail(e: EventRow, g: GuestRow, closesAt: string | null, updated: boolean): Mail {
  return {
    subject: guestSubject(e),
    body:
      `Dear ${first(g)},\n\n` +
      (updated ? `Thanks, we've updated your RSVP. Here's what we have now:\n\n` : `Thank you! Here's what we've noted:\n\n`) +
      `${summary(g)}\n\n` +
      `If anything above is wrong, just reply to this email with the correction ` +
      `(for example "Guests I'm bringing: 3").\n\n` +
      `Seats are confirmed when RSVPs close` +
      (closesAt ? ` at ${fmtIst(closesAt)}` : "") +
      `, and we'll email you then.` +
      sign,
  };
}

export function confirmMail(e: EventRow, g: GuestRow, seats: number): Mail {
  return {
    subject: guestSubject(e),
    body:
      `Dear ${first(g)},\n\n` +
      `Good news: your place at ${e.name} is CONFIRMED for ${seats} ${seats === 1 ? "person" : "people"}.\n\n` +
      `${summary(g)}\n\n` +
      `We look forward to seeing you.` +
      sign,
  };
}

export function waitlistMail(e: EventRow, g: GuestRow): Mail {
  return {
    subject: guestSubject(e),
    body:
      `Dear ${first(g)},\n\n` +
      `Thank you for your RSVP to ${e.name}. The venue is now full, so you are on the WAITLIST ` +
      `and do NOT currently have a confirmed seat (you asked for ${1 + g.plusOnes}).\n\n` +
      `If a seat becomes available, the host will contact you directly. We're sorry we couldn't fit everyone in.` +
      sign,
  };
}

export function escalationMail(e: EventRow, g: GuestRow): Mail {
  return {
    subject: `${tag(e)} ESCALATION [${g.guestCode}]`,
    body:
      `VIP guest ${g.guestCode} (${g.name}, ${g.email}) has not replied, and the RSVP window for ${e.name} has closed.\n\n` +
      `They are NOT counted in the final headcount. This is your call: contact them directly if you want to hold a seat.\n\n` +
      `We sent the invitation and ${g.remindersSent} reminder(s).` +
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
