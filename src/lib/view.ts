// Public, read-only view of an event for the status page. Guest emails are masked
// because the app has no login wall.

import type { EventBundle } from "./store";

export function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!domain) return "***";
  const keep = user.slice(0, Math.min(2, user.length));
  return `${keep}${"*".repeat(Math.max(1, user.length - keep.length))}@${domain}`;
}

export function eventView(b: EventBundle) {
  const { event, guests, outbox, inbound } = b;
  const byId = new Map(guests.map((g) => [g.id, g]));
  const seated = guests.reduce((s, g) => s + (g.finalStatus === "ATTENDING" ? g.finalCount ?? 0 : 0), 0);
  const pendingYesSeats = guests.reduce((s, g) => s + (g.rsvp === "YES" ? 1 + g.plusOnes : 0), 0);
  const final = outbox.find((o) => o.kind === "FINAL");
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
      warnings: event.warnings,
      notes: event.notes,
      sheetSyncedAt: event.sheetSyncedAt ?? null,
      sheetError: event.sheetError ?? null,
    },
    stats: {
      guests: guests.length,
      replied: guests.filter((g) => g.replied).length,
      yesSeats: event.status === "CLOSED" ? seated : pendingYesSeats,
      emailsSent: outbox.filter((o) => o.status === "SENT").length,
      emailsPending: outbox.filter((o) => o.status === "PENDING").length,
    },
    guests: guests.map((g) => ({
      guestCode: g.guestCode,
      name: g.name,
      email: maskEmail(g.email),
      vip: g.vip,
      rsvp: g.rsvp,
      plusOnes: g.plusOnes,
      dietary: g.dietary.map((d) => d.requirement),
      remindersSent: g.remindersSent,
      clarifySent: g.clarifySent,
      optedOut: g.optedOut,
      unreachable: g.unreachable,
      decidedAt: g.decidedAt,
      finalStatus: g.finalStatus,
      finalCount: g.finalCount,
    })),
    outbox: outbox
      .slice()
      .sort((a, b) => (b.sentAt ?? b.createdAt).localeCompare(a.sentAt ?? a.createdAt))
      .map((o) => ({
        kind: o.kind,
        to: o.guestId && o.kind !== "ESCALATION" ? byId.get(o.guestId)?.guestCode ?? "?" : "HOST",
        subject: o.subject,
        status: o.status,
        sentAt: o.sentAt,
        error: o.error,
      })),
    inbound: inbound
      .slice()
      .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
      .map((i) => ({
        from: i.guestId ? byId.get(i.guestId)?.guestCode ?? "?" : maskEmail(i.fromEmail),
        subject: i.subject,
        receivedAt: i.receivedAt,
        note: i.note,
        intent: i.classification?.intent ?? null,
        source: i.classification?.source ?? null,
      })),
    finalReport: final ? { subject: final.subject, body: final.body, status: final.status, sentAt: final.sentAt } : null,
  };
}

export type EventView = ReturnType<typeof eventView>;
