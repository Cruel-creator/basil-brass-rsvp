// Public, read-only view of an event for the status page. Guest emails are masked
// because the app has no login wall. Everything the page shows is derived here
// from stored facts; the client only renders it.

import { allocateSeats, seatingOrder } from "./allocate";
import { dietaryCounts } from "./report";
import type { EventBundle } from "./store";
import type { GuestRow, InboundRow, OutboxRow } from "./types";

export function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!domain) return "***";
  const keep = user.slice(0, Math.min(2, user.length));
  return `${keep}${"*".repeat(Math.max(1, user.length - keep.length))}@${domain}`;
}

export type TimelineTone = "neutral" | "good" | "warn" | "bad" | "brass";

export interface TimelineItem {
  id: string;
  at: string;
  tone: TimelineTone;
  icon: "upload" | "send" | "reply" | "reminder" | "question" | "bounce" | "auto" | "close" | "report" | "escalate" | "seat" | "clock";
  title: string;
  detail?: string;
  upcoming?: boolean;
}

export interface SeatParty {
  guestCode: string;
  firstName: string;
  vip: boolean;
  seats: number;
  status: "seated" | "waitlisted";
}

/**
 * What the screen calls each guest: their first name, or the full name when two
 * guests share a first name. Guest IDs stay in emails and the host's report only.
 */
function displayNames(guests: GuestRow[]): Map<string, string> {
  const first = (g: GuestRow) => g.name.trim().split(/\s+/)[0] || g.guestCode;
  const counts = new Map<string, number>();
  for (const g of guests) counts.set(first(g).toLowerCase(), (counts.get(first(g).toLowerCase()) ?? 0) + 1);
  return new Map(guests.map((g) => [g.id, (counts.get(first(g).toLowerCase()) ?? 0) > 1 ? g.name.trim() : first(g)]));
}

/** Replaces guest IDs (G001) inside engine notes with the names shown on screen. */
function nameCodes(text: string, guests: GuestRow[], names: Map<string, string>): string {
  if (!guests.length) return text;
  const byCode = new Map(guests.map((g) => [g.guestCode, names.get(g.id) ?? g.guestCode]));
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(?<![\\w-])(${[...byCode.keys()].map(esc).join("|")})(?![\\w-])`, "g");
  return text.replace(re, (m) => byCode.get(m) ?? m);
}

/** Who gets a seat, in the order seats are handed out. Before close it is a live projection. */
function seatPlan(guests: GuestRow[], capacity: number, closed: boolean, names: Map<string, string>): SeatParty[] {
  const projected = new Map(allocateSeats(guests, capacity).map((a) => [a.guestId, a.finalStatus]));
  return seatingOrder(guests).map((g) => {
    const status = closed ? g.finalStatus : projected.get(g.id);
    return {
      guestCode: g.guestCode,
      firstName: names.get(g.id) ?? g.name,
      vip: g.vip,
      seats: 1 + Math.max(0, g.plusOnes),
      status: status === "ATTENDING" ? "seated" : "waitlisted",
    };
  });
}

/** Turns an engine note ("G001: YES, party of 4 [llm, confidence 1.00]") into "Coming, party of 4". */
function cleanNote(note: string | null): string {
  if (!note) return "";
  const text = note
    .replace(/\s*\[(llm|keywords), confidence [\d.]+\]\s*$/, "")
    .replace(/^[^:]+:\s*/, "")
    .replace(/\bYES\b/g, "coming");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function buildTimeline(b: EventBundle, names: Map<string, string>): TimelineItem[] {
  const { event, guests, outbox, inbound } = b;
  const code = names;
  const items: TimelineItem[] = [];
  const sent = outbox.filter((o) => o.status === "SENT" && o.sentAt) as (OutboxRow & { sentAt: string })[];

  items.push({
    id: "upload",
    at: event.createdAt,
    tone: "neutral",
    icon: "upload",
    title: "Guest list uploaded",
    detail: `${guests.length} guest${guests.length === 1 ? "" : "s"}, ${event.capacity} seats`,
  });

  // Group bursts of the same email kind (invites, close notices) into one line.
  const group = (kind: OutboxRow["kind"], title: (n: number) => string, icon: TimelineItem["icon"], tone: TimelineTone) => {
    const rows = sent.filter((o) => o.kind === kind).sort((a, b) => a.sentAt.localeCompare(b.sentAt));
    if (!rows.length) return;
    items.push({
      id: `g-${kind}`,
      at: rows[0].sentAt,
      tone,
      icon,
      title: title(rows.length),
      detail: rows.map((r) => (r.guestId ? code.get(r.guestId) : "host")).join(", "),
    });
  };
  group("INVITE", (n) => `Invitations sent to ${n} guest${n === 1 ? "" : "s"}`, "send", "neutral");
  group("CONFIRM", (n) => `Seat confirmations sent to ${n} guest${n === 1 ? "" : "s"}`, "seat", "good");
  group("WAITLIST", (n) => `Waitlist notices sent to ${n} guest${n === 1 ? "" : "s"}`, "seat", "warn");

  for (const o of sent) {
    const who = o.guestId ? code.get(o.guestId) ?? "?" : "host";
    if (o.kind === "REMINDER")
      items.push({ id: o.id, at: o.sentAt, tone: "neutral", icon: "reminder", title: `Reminder ${o.seq} of 2 sent to ${who}` });
    if (o.kind === "CLARIFY")
      items.push({ id: o.id, at: o.sentAt, tone: "warn", icon: "question", title: `Clarifying question sent to ${who}`, detail: "Their reply was unclear; this is the only follow-up." });
    if (o.kind === "ESCALATION")
      items.push({ id: o.id, at: o.sentAt, tone: "brass", icon: "escalate", title: `Escalated to host: VIP ${who} never replied`, detail: "Not counted in the headcount. The host decides." });
    if (o.kind === "FINAL")
      items.push({ id: o.id, at: o.sentAt, tone: "good", icon: "report", title: "Final headcount emailed to the host" });
  }

  for (const i of inbound as InboundRow[]) {
    if (!i.guestId) continue;
    const who = code.get(i.guestId) ?? "?";
    if (i.note?.startsWith("bounce")) {
      items.push({ id: i.id, at: i.receivedAt, tone: "bad", icon: "bounce", title: `${who}'s email address bounced`, detail: "They never received the invitation." });
      continue;
    }
    if (i.isAuto) {
      items.push({ id: i.id, at: i.receivedAt, tone: "neutral", icon: "auto", title: `Auto-reply from ${who} ignored`, detail: "Out-of-office messages don't count as a reply." });
      continue;
    }
    const intent = i.classification?.intent;
    const text = cleanNote(i.note);
    const tone: TimelineTone = /declined|not attending|still unclear/i.test(text)
      ? "bad"
      : intent === "yes" || /\bcoming\b/i.test(text)
        ? "good"
        : "warn";
    items.push({
      id: i.id,
      at: i.receivedAt,
      tone,
      icon: "reply",
      title: `${who} replied`,
      detail: text || undefined,
    });
  }

  if (event.status === "CLOSED" && event.closedAt) {
    items.push({ id: "closed", at: event.closedAt, tone: "neutral", icon: "close", title: "RSVPs closed and seats allocated" });
  } else if (event.closesAt) {
    items.push({ id: "closes", at: event.closesAt, tone: "neutral", icon: "clock", title: "RSVPs close", detail: "Seats are allocated and the host gets the Final headcount.", upcoming: true });
  }

  // Same-time items keep a stable, logical order (uploads before sends before replies).
  return items.sort((a, b) => a.at.localeCompare(b.at) || Number(!!a.upcoming) - Number(!!b.upcoming));
}

/**
 * What happens next while RSVPs are open: the earliest reminder still due before close
 * (mirrors the engine's reminder rule) and who was sent the clarifying question.
 */
function liveView(b: EventBundle, names: Map<string, string>) {
  const { event, guests, outbox } = b;
  if (event.status === "CLOSED" || !event.closesAt) return null;
  const closes = Date.parse(event.closesAt);
  const gapMs = event.gapMin * 60_000;
  const due: { at: number; name: string; seq: number }[] = [];
  for (const g of guests) {
    if (g.replied || g.optedOut || g.unreachable || !g.inviteSentAt || g.remindersSent >= 2) continue;
    const n = g.remindersSent + 1;
    const last = outbox
      .filter((o) => o.guestId === g.id && o.kind === "REMINDER")
      .map((o) => Date.parse(o.sentAt ?? o.createdAt))
      .sort((x, y) => y - x)[0];
    const at = Math.max(Date.parse(g.inviteSentAt) + gapMs * n, last === undefined ? 0 : last + gapMs);
    if (at < closes) due.push({ at, name: names.get(g.id) ?? g.name, seq: n });
  }
  due.sort((x, y) => x.at - y.at);
  const first = due[0];
  // Reminders due within the same minute go out together.
  const batch = first ? due.filter((d) => d.at - first.at < 60_000) : [];
  return {
    nextReminder: first ? { at: new Date(first.at).toISOString(), names: batch.map((d) => d.name), seq: first.seq } : null,
    clarifying: guests.filter((g) => g.rsvp === "CLARIFYING").map((g) => names.get(g.id) ?? g.name),
    waiting: guests.filter((g) => !g.replied && !g.optedOut && !g.unreachable).length,
  };
}

export function eventView(b: EventBundle) {
  const { event, guests, outbox } = b;
  const closed = event.status === "CLOSED";
  const final = outbox.find((o) => o.kind === "FINAL");
  const names = displayNames(guests);
  const plan = seatPlan(guests, event.capacity, closed, names);
  const seated = plan.filter((p) => p.status === "seated").reduce((s, p) => s + p.seats, 0);
  const ordered = [...guests].sort((a, b) => a.rosterOrder - b.rosterOrder);

  return {
    event: {
      id: event.id,
      eventCode: event.eventCode,
      name: event.name,
      capacity: event.capacity,
      hostEmail: maskEmail(event.hostEmail),
      gapMin: event.gapMin,
      windowMin: event.windowMin,
      status: event.status,
      t0: event.t0,
      closesAt: event.closesAt,
      closedAt: event.closedAt,
      createdAt: event.createdAt,
      warnings: event.warnings,
      notes: event.notes,
    },
    stats: {
      guests: guests.length,
      replied: guests.filter((g) => g.replied).length,
      seated,
      waitlistedSeats: plan.filter((p) => p.status === "waitlisted").reduce((s, p) => s + p.seats, 0),
      emailsSent: outbox.filter((o) => o.status === "SENT").length,
      emailsPending: outbox.filter((o) => o.status === "PENDING").length,
    },
    seatPlan: plan,
    live: liveView(b, names),
    timeline: buildTimeline(b, names),
    guests: ordered.map((g) => ({
      guestCode: g.guestCode,
      name: g.name,
      displayName: names.get(g.id) ?? g.name,
      email: maskEmail(g.email),
      vip: g.vip,
      rsvp: g.rsvp,
      replied: g.replied,
      plusOnes: g.plusOnes,
      dietary: g.dietary.map((d) => d.requirement),
      remindersSent: g.remindersSent,
      clarifySent: g.clarifySent,
      optedOut: g.optedOut,
      unreachable: g.unreachable,
      finalStatus: g.finalStatus,
      finalCount: g.finalCount,
    })),
    report: closed
      ? {
          total: seated,
          rows: ordered.map((g) => ({
            guestCode: g.guestCode,
            name: names.get(g.id) ?? g.name,
            vip: g.vip,
            status: g.finalStatus ?? "NO_REPLY",
            count: g.finalCount ?? 0,
          })),
          dietary: [...dietaryCounts(ordered)].map(([label, count]) => ({ label, count })),
          notes: [...event.warnings, ...event.notes].map((n) => nameCodes(n, guests, names)),
          email: final ? { subject: final.subject, body: final.body, status: final.status, sentAt: final.sentAt } : null,
        }
      : null,
  };
}

export type EventView = ReturnType<typeof eventView>;

/** Summary for a recent-event card: replies, seats taken, and who is (or would be) seated. */
export function eventCard(b: EventBundle) {
  const v = eventView(b);
  const seated = v.seatPlan.filter((p) => p.status === "seated");
  const byCode = new Map(v.guests.map((g) => [g.guestCode, g]));
  return {
    replied: v.stats.replied,
    guests: v.stats.guests,
    seated: v.stats.seated,
    capacity: v.event.capacity,
    people: seated.map((p) => ({ name: byCode.get(p.guestCode)?.name ?? p.firstName, vip: p.vip })),
  };
}
export type EventCard = ReturnType<typeof eventCard>;
