// The RSVP engine. All business rules live here; the LLM only parses text.
//
// Flow: upload -> validate -> queue invites -> ticks (read replies, apply rules,
// queue reminders/clarifications, send outbox) -> close (allocate seats, notify).

import { randomUUID } from "node:crypto";
import { allocateSeats } from "./allocate";
import type { Inbox, Mailer } from "./mail";
import { eventCodeFromSubject, isAutoReply, isBounce, stripQuoted } from "./mailtext";
import { understandReply, type ReplyParser } from "./parse";
import { buildFinalReport } from "./report";
import { buildSheetPayload, type SheetPusher } from "./sheets";
import type { Store } from "./store";
import * as T from "./templates";
import type {
  EventRow,
  GuestRow,
  IncomingMail,
  InboundRow,
  OutboxKind,
  OutboxRow,
  ParsedReply,
} from "./types";
import { validateWorkbook, isValidEmail } from "./validate";

export interface Deps {
  store: Store;
  mailer: Mailer | null;
  inbox: Inbox | null;
  parser: ReplyParser | null;
  now?: () => Date;
  /** Max emails sent per event per tick (keeps serverless calls short). */
  sendBatch?: number;
  /** Optional: writes the final headcount to a Google Sheet once the event closes. */
  sheet?: SheetPusher | null;
}

export const MAX_REMINDERS = 2;
/** First acknowledgement + up to 3 "we've updated your RSVP" replies. */
const MAX_ACKS = 4;
const LOCK_TTL_MS = 55_000;
const MAX_SEND_ATTEMPTS = 5;

const PRIORITY: Record<OutboxKind, number> = {
  ESCALATION: 0,
  FINAL: 1,
  INVITE: 2,
  CLARIFY: 3,
  REMINDER: 4,
  ACK: 5,
  WAITLIST: 6,
  CONFIRM: 7,
};

const nowOf = (d: Deps) => (d.now ? d.now() : new Date());
const iso = (d: Date) => d.toISOString();
const addMin = (isoStr: string, min: number) => new Date(Date.parse(isoStr) + min * 60_000).toISOString();

/** May this guest receive email right now? (brief: never email decliners or opt-outs) */
export function canEmail(g: GuestRow): boolean {
  return !g.optedOut && !g.unreachable && g.rsvp !== "NO" && g.rsvp !== "NOT_ATTENDING";
}

// ======================================================================= upload

export interface UploadResult {
  ok: boolean;
  eventId?: string;
  errors: string[];
  warnings: string[];
  hostNotified: boolean;
}

export async function createEventFromUpload(deps: Deps, buf: Buffer, fileName: string): Promise<UploadResult> {
  const now = nowOf(deps);
  const v = await validateWorkbook(buf, fileName);
  const errors = [...v.errors];

  if (!deps.mailer) errors.push("Email sending is not configured on the server (SMTP settings missing), so invitations cannot go out.");
  if (v.ok && v.event.eventCode) {
    const clash = await deps.store.findRunningByCode(v.event.eventCode);
    if (clash) errors.push(`Event ${v.event.eventCode} is already running. Wait for it to close or use a different event_id.`);
  }

  if (errors.length) {
    // Nothing goes to guests. Tell the host if we can reach them.
    let hostNotified = false;
    const host = v.event.hostEmail;
    if (deps.mailer && host && isValidEmail(host)) {
      try {
        await deps.mailer.send({
          to: host,
          subject: T.rejectedSubject(v.event.eventCode),
          text: T.rejectedBody(fileName, errors, v.warnings),
        });
        hostNotified = true;
      } catch {
        hostNotified = false;
      }
    }
    return { ok: false, errors, warnings: v.warnings, hostNotified };
  }

  const e = v.event as Required<typeof v.event>;
  const event: EventRow = {
    id: randomUUID(),
    eventCode: e.eventCode,
    name: e.name,
    capacity: e.capacity,
    hostEmail: e.hostEmail,
    gapMin: e.gapMin,
    windowMin: e.windowMin,
    status: "RUNNING",
    t0: null,
    closesAt: null,
    closedAt: null,
    warnings: v.warnings,
    notes: [],
    createdAt: iso(now),
  };
  const guests: GuestRow[] = v.guests.map((g, i) => ({
    id: randomUUID(),
    eventId: event.id,
    guestCode: g.guestCode,
    name: g.name,
    email: g.email,
    vip: g.vip,
    rosterOrder: i,
    rsvp: "PENDING",
    replied: false,
    remindersSent: 0,
    clarifySent: false,
    optedOut: false,
    unreachable: false,
    plusOnes: 0,
    plusOnesAssumed: false,
    dietary: [],
    decidedAt: null,
    lastReplyAt: null,
    inviteSentAt: null,
    finalStatus: null,
    finalCount: null,
  }));
  const invites = guests.map((g) => {
    const m = T.inviteMail(event, g);
    return newOutbox(event, g.id, g.email, "INVITE", 1, m, null, now);
  });

  await deps.store.createEvent(event, guests, invites);

  // Send the first batch straight away so the window starts now.
  try {
    await processEvent(deps, event.id);
  } catch {
    // The next tick will retry; the upload itself succeeded.
  }
  return { ok: true, eventId: event.id, errors: [], warnings: v.warnings, hostNotified: false };
}

function newOutbox(
  e: EventRow,
  guestId: string | null,
  to: string,
  kind: OutboxKind,
  seq: number,
  m: T.Mail,
  inReplyTo: string | null,
  now: Date,
): OutboxRow {
  return {
    id: randomUUID(),
    eventId: e.id,
    guestId,
    toEmail: to,
    kind,
    seq,
    subject: m.subject,
    body: m.body,
    inReplyTo,
    status: "PENDING",
    attempts: 0,
    messageId: null,
    sentAt: null,
    error: null,
    createdAt: iso(now),
  };
}

// ======================================================================= tick

export interface TickResult {
  ingested: number;
  events: { id: string; code: string; status: string; sent: number; skipped?: string }[];
  errors: string[];
}

export async function tick(deps: Deps): Promise<TickResult> {
  const result: TickResult = { ingested: 0, events: [], errors: [] };
  const now = nowOf(deps);

  try {
    result.ingested = await ingestInbox(deps, now);
  } catch (err) {
    result.errors.push(`inbox: ${(err as Error).message}`);
  }

  const ids = await deps.store.listActiveEventIds(now);
  for (const id of ids) {
    try {
      const r = await processEvent(deps, id);
      result.events.push(r);
    } catch (err) {
      result.errors.push(`event ${id}: ${(err as Error).message}`);
    }
  }
  return result;
}

// ------------------------------------------------------------------ inbox

async function ingestInbox(deps: Deps, now: Date): Promise<number> {
  if (!deps.inbox) return 0;
  const active = await deps.store.listActiveEventIds(now);
  if (!active.length) return 0;
  if (!(await deps.store.tryLock("inbox", now, LOCK_TTL_MS))) return 0;
  try {
    // Only mail that arrived after the oldest active event was created can be an RSVP.
    const events = (await deps.store.listEvents(200)).filter((e) => active.includes(e.id));
    const oldest = Math.min(...events.map((e) => Date.parse(e.createdAt)));
    const since = new Date(oldest - 5 * 60 * 1000);
    const mails = await deps.inbox.fetchSince(since, (id) => deps.store.hasInbound(id), 100);
    let n = 0;
    for (const m of mails) {
      const row = await routeMail(deps, m);
      if (!row.guestId) {
        // Not from a guest (e.g. the mailbox owner's other mail): keep only the
        // Message-ID so it is never read twice. Never store its sender, subject or body.
        row.fromEmail = "";
        row.subject = "";
        row.bodyText = "";
        row.processed = true;
        row.note = "not from a guest on a running event; ignored and not stored";
      }
      if (await deps.store.insertInbound(row)) n++;
    }
    return n;
  } finally {
    await deps.store.unlock("inbox");
  }
}

/** you+g001@x.com and you@x.com are the same mailbox (replies to plus-addresses come from the base address). */
export function sameMailbox(a: string, b: string): boolean {
  const base = (e: string) => {
    const [u, d] = e.toLowerCase().split("@");
    return `${u.split("+")[0]}@${d}`;
  };
  return base(a) === base(b);
}

/** Works out which event/guest a message belongs to. Never guesses: unmatched mail is stored and ignored. */
async function routeMail(deps: Deps, m: IncomingMail): Promise<InboundRow> {
  const row: InboundRow = {
    id: randomUUID(),
    messageId: m.messageId,
    eventId: null,
    guestId: null,
    fromEmail: m.fromEmail,
    subject: m.subject.slice(0, 300),
    bodyText: m.text.slice(0, 20_000),
    receivedAt: iso(m.receivedAt),
    isAuto: false,
    classification: null,
    processed: false,
    note: null,
  };

  if (isBounce(m)) {
    row.isAuto = true;
    row.note = "bounce";
    const addrs = [...new Set((m.text.match(/[^\s<>()"'@]+@[^\s<>()"'@]+\.[a-z]{2,}/gi) ?? []).map((a) => a.toLowerCase()))];
    for (const a of addrs) {
      const hits = await deps.store.findRunningGuestsByEmail(a);
      if (hits.length) {
        row.eventId = hits[0].event.id;
        row.guestId = hits[0].guest.id;
        break;
      }
    }
    if (!row.eventId) row.processed = true;
    return row;
  }

  if (isAutoReply(m)) {
    row.isAuto = true;
    row.note = "auto-reply (ignored, not counted as a reply)";
  }

  // 1) Thread headers -> the email we sent.
  const refs = [m.inReplyTo, ...m.references].filter((x): x is string => !!x);
  const sent = await deps.store.findOutboxByMessageIds(refs);
  if (sent && sent.guestId && sent.kind !== "ESCALATION") {
    const b = await deps.store.loadBundle(sent.eventId);
    const g = b?.guests.find((x) => x.id === sent.guestId);
    // Only trust the thread if the sender is that guest's mailbox (forwarded threads are not RSVPs).
    if (g && sameMailbox(g.email, m.fromEmail)) {
      row.eventId = sent.eventId;
      row.guestId = sent.guestId;
      return row;
    }
  }

  // 2) Sender address on a running roster; 3) disambiguate with the [EV-xx] subject tag.
  const hits = await deps.store.findRunningGuestsByEmail(m.fromEmail);
  if (hits.length === 1) {
    row.eventId = hits[0].event.id;
    row.guestId = hits[0].guest.id;
  } else if (hits.length > 1) {
    const code = eventCodeFromSubject(m.subject);
    const hit = code ? hits.find((h) => h.event.eventCode.toLowerCase() === code.toLowerCase()) : undefined;
    if (hit) {
      row.eventId = hit.event.id;
      row.guestId = hit.guest.id;
    } else {
      row.processed = true;
      row.note = "sender is on several running events and the subject has no event tag; not counted";
    }
  } else {
    row.processed = true;
    row.note = row.note ?? "sender is not on any running guest list; not counted";
  }
  return row;
}

// ------------------------------------------------------------------ per event

export async function processEvent(deps: Deps, eventId: string) {
  const now = nowOf(deps);
  const store = deps.store;
  if (!(await store.tryLock(`event:${eventId}`, now, LOCK_TTL_MS))) {
    return { id: eventId, code: "?", status: "?", sent: 0, skipped: "locked by another tick" };
  }
  try {
    const b = await store.loadBundle(eventId);
    if (!b) return { id: eventId, code: "?", status: "missing", sent: 0 };
    const { event, guests, outbox, inbound } = b;
    const newRows: OutboxRow[] = [];
    const queue = (r: OutboxRow) => {
      const dup = [...outbox, ...newRows].some(
        (o) => o.guestId === r.guestId && o.kind === r.kind && o.seq === r.seq,
      );
      if (!dup) newRows.push(r);
    };
    const byId = new Map(guests.map((g) => [g.id, g]));

    // 1) replies
    for (const msg of inbound.filter((i) => !i.processed)) {
      await handleInbound(deps, event, byId, outbox, msg, queue, now);
      await store.updateInbound(msg);
    }

    if (event.status === "RUNNING") {
      // 2) reminders
      queueReminders(event, guests, [...outbox, ...newRows], queue, now);
      // 3) close
      if (event.closesAt && now.getTime() >= Date.parse(event.closesAt)) {
        closeEvent(event, guests, [...outbox, ...newRows], queue, now);
      }
    }

    await store.addOutbox(newRows);
    outbox.push(...newRows);

    // 4) send
    const sent = await drainOutbox(deps, event, guests, outbox, inbound, now);

    // 5) Google Sheet copy of the final headcount: once, retried on later ticks if it fails.
    //    The email to the host is the source of truth; a Sheet problem never blocks it.
    if (event.status === "CLOSED" && deps.sheet && !event.sheetSyncedAt) {
      try {
        await deps.sheet(buildSheetPayload(event, guests));
        event.sheetSyncedAt = iso(nowOf(deps));
        event.sheetError = null;
      } catch (err) {
        event.sheetError = (err as Error).message.slice(0, 300);
      }
    }

    await store.saveGuests(guests);
    await store.saveEvent(event);
    return { id: eventId, code: event.eventCode, status: event.status, sent };
  } finally {
    await store.unlock(`event:${eventId}`);
  }
}

async function handleInbound(
  deps: Deps,
  event: EventRow,
  byId: Map<string, GuestRow>,
  outbox: OutboxRow[],
  msg: InboundRow,
  queue: (r: OutboxRow) => void,
  now: Date,
) {
  msg.processed = true;
  const g = msg.guestId ? byId.get(msg.guestId) : undefined;
  if (!g) {
    msg.note = msg.note ?? "no matching guest";
    return;
  }
  if (event.status !== "RUNNING" || (event.closesAt && Date.parse(msg.receivedAt) >= Date.parse(event.closesAt))) {
    msg.note = "received after the RSVP window closed; ignored";
    return;
  }
  if (msg.note === "bounce") {
    g.unreachable = true;
    msg.note = `bounce: ${g.guestCode}'s address could not receive mail`;
    return;
  }
  if (msg.isAuto) return; // out-of-office etc.: not a reply, reminders continue

  const text = stripQuoted(msg.bodyText);
  const parsed = await understandReply(text, deps.parser);
  msg.classification = parsed;
  const note = applyReply(event, g, parsed, msg.receivedAt, outbox, queue, now, msg.messageId);
  msg.note = note;
}

/**
 * The RSVP state machine for one guest reply. Returns a short note for the log.
 * Rules: one clarifying email max; decliners/opt-outs are never emailed; a
 * guest who declined and later clearly says yes re-enters the seat queue with
 * the time of that new reply.
 */
export function applyReply(
  event: EventRow,
  g: GuestRow,
  p: ParsedReply,
  receivedAt: string,
  outbox: OutboxRow[],
  queue: (r: OutboxRow) => void,
  now: Date,
  replyToMessageId: string | null = null,
): string {
  const prev = g.rsvp;
  g.replied = true;
  g.lastReplyAt = receivedAt;
  const notes: string[] = [];
  // Answer in the guest's own thread: reply to the message they just sent.
  const threadOf = () =>
    replyToMessageId ?? outbox.find((o) => o.guestId === g.id && o.kind === "INVITE")?.messageId ?? null;
  const ackCount = () => outbox.filter((o) => o.guestId === g.id && o.kind === "ACK").length;
  const sendAck = (updated: boolean) => {
    const n = ackCount() + 1;
    if (n > MAX_ACKS || !canEmail(g)) return;
    queue(newOutbox(event, g.id, g.email, "ACK", n, T.ackMail(event, g, event.closesAt, updated), threadOf(), now));
  };

  if (p.optOut && !g.optedOut) {
    g.optedOut = true;
    notes.push("asked not to be emailed again");
  }

  const becomeYes = (plusOnes: number, assumed: boolean) => {
    const wasYes = g.rsvp === "YES";
    const before = JSON.stringify([g.plusOnes, g.dietary]);
    g.rsvp = "YES";
    g.plusOnes = plusOnes;
    g.plusOnesAssumed = assumed;
    if (p.dietary.length) g.dietary = p.dietary;
    if (!wasYes) g.decidedAt = receivedAt; // reply order = when they became a clear yes
    if (!wasYes) sendAck(false);
    else if (before !== JSON.stringify([g.plusOnes, g.dietary])) sendAck(true);
    notes.push(
      `${prev === "NO" || prev === "NOT_ATTENDING" ? "changed mind: " : wasYes ? "updated: " : ""}YES, party of ${1 + plusOnes}` +
        (assumed ? " (plus-ones unclear, counted as 0)" : ""),
    );
  };

  // A guest who is already a YES (or who we asked how many they'll bring) and who
  // now just states a number or dietary needs is correcting their RSVP, not
  // being unclear: "I said 4 people: my wife and two kids".
  const isCorrection =
    p.intent === "unclear" &&
    (prev === "YES" || prev === "CLARIFYING") &&
    !p.plusOnesAmbiguous &&
    (p.plusOnesMentioned || p.dietary.length > 0);
  if (isCorrection) {
    becomeYes(p.plusOnesMentioned && p.plusOnes !== null ? p.plusOnes : g.plusOnes, false);
    return `${g.guestCode}: ${notes.join("; ")} [${p.source}, confidence ${p.confidence.toFixed(2)}]`;
  }

  switch (p.intent) {
    case "yes": {
      if (p.plusOnesAmbiguous || p.plusOnes === null) {
        if (!g.clarifySent && canEmail(g) && prev !== "NO" && prev !== "NOT_ATTENDING") {
          g.rsvp = "CLARIFYING";
          g.clarifySent = true;
          if (p.dietary.length) g.dietary = p.dietary;
          queue(newOutbox(event, g.id, g.email, "CLARIFY", 1, T.clarifyMail(event, g, true, event.closesAt), threadOf(), now));
          notes.push("coming, but number of guests unclear: sent the one clarifying email");
        } else {
          becomeYes(0, true);
        }
      } else {
        becomeYes(p.plusOnes, false);
      }
      break;
    }
    case "no": {
      g.rsvp = "NO";
      g.plusOnes = 0;
      notes.push(p.optOut ? "not attending (opted out)" : "declined");
      break;
    }
    case "maybe":
    case "unclear": {
      if (prev === "YES") {
        notes.push("follow-up message without a clear change; kept as YES");
      } else if (prev === "NO" || prev === "NOT_ATTENDING") {
        notes.push("unclear message after declining; still not attending (cannot email them)");
      } else if (prev === "CLARIFYING" || g.clarifySent) {
        g.rsvp = "NOT_ATTENDING";
        notes.push("still unclear after the clarifying email: counted as not attending");
      } else if (g.optedOut) {
        g.rsvp = "NOT_ATTENDING";
        notes.push("unclear and asked not to be emailed: counted as not attending");
      } else {
        g.rsvp = "CLARIFYING";
        g.clarifySent = true;
        queue(newOutbox(event, g.id, g.email, "CLARIFY", 1, T.clarifyMail(event, g, false, event.closesAt), threadOf(), now));
        notes.push(`${p.intent}: sent the one clarifying email`);
      }
      break;
    }
  }
  return `${g.guestCode}: ${notes.join("; ")} [${p.source}, confidence ${p.confidence.toFixed(2)}]`;
}

function queueReminders(
  event: EventRow,
  guests: GuestRow[],
  outbox: OutboxRow[],
  queue: (r: OutboxRow) => void,
  now: Date,
) {
  if (!event.closesAt) return;
  const closes = Date.parse(event.closesAt);
  if (now.getTime() >= closes) return;
  for (const g of guests) {
    if (g.replied || !canEmail(g) || !g.inviteSentAt || g.remindersSent >= MAX_REMINDERS) continue;
    const n = g.remindersSent + 1;
    const dueAt = Date.parse(addMin(g.inviteSentAt, event.gapMin * n));
    // Space reminders by at least one gap even if ticks were missed.
    const last = outbox
      .filter((o) => o.guestId === g.id && o.kind === "REMINDER")
      .map((o) => Date.parse(o.sentAt ?? o.createdAt))
      .sort((a, b) => b - a)[0];
    const spaced = last === undefined || now.getTime() - last >= event.gapMin * 60_000;
    if (now.getTime() >= dueAt && dueAt < closes && spaced) {
      const invite = outbox.find((o) => o.guestId === g.id && o.kind === "INVITE");
      queue(newOutbox(event, g.id, g.email, "REMINDER", n, T.reminderMail(event, g, n, event.closesAt), invite?.messageId ?? null, now));
      g.remindersSent = n;
    }
  }
}

export function closeEvent(
  event: EventRow,
  guests: GuestRow[],
  outbox: OutboxRow[],
  queue: (r: OutboxRow) => void,
  now: Date,
) {
  // Unresolved clarifications count as not attending.
  for (const g of guests) if (g.rsvp === "CLARIFYING") g.rsvp = "NOT_ATTENDING";

  const allocs = allocateSeats(guests, event.capacity);
  for (const a of allocs) {
    const g = guests.find((x) => x.id === a.guestId)!;
    g.finalStatus = a.finalStatus;
    g.finalCount = a.finalCount;
  }

  const notes: string[] = [];
  for (const g of guests) {
    if (g.plusOnesAssumed && g.finalStatus === "ATTENDING")
      notes.push(`${g.guestCode}: number of plus-ones was unclear, counted as 0.`);
    if (g.optedOut && (g.finalStatus === "ATTENDING" || g.finalStatus === "WAITLISTED"))
      notes.push(`${g.guestCode} asked not to be emailed, so was not told they are ${g.finalStatus}.`);
    if (g.unreachable) notes.push(`${g.guestCode}: email could not be delivered (${g.email}).`);
    if (g.vip && g.replied && g.finalStatus === "DECLINED" && g.rsvp === "NOT_ATTENDING")
      notes.push(`VIP ${g.guestCode} replied but never gave a clear answer; counted as not attending.`);
  }
  event.notes = notes;


  // VIPs who never replied: the host's call, flagged straight away.
  for (const g of guests) {
    if (g.vip && !g.replied) {
      queue(newOutbox(event, g.id, event.hostEmail, "ESCALATION", 1, T.escalationMail(event, g), null, now));
    }
  }
  for (const g of guests) {
    if (!canEmail(g)) continue;
    // inReplyTo null: the sender threads these onto the guest's latest message.
    if (g.finalStatus === "WAITLISTED")
      queue(newOutbox(event, g.id, g.email, "WAITLIST", 1, T.waitlistMail(event, g), null, now));
    if (g.finalStatus === "ATTENDING")
      queue(newOutbox(event, g.id, g.email, "CONFIRM", 1, T.confirmMail(event, g, g.finalCount ?? 1), null, now));
  }
  queue(newOutbox(event, null, event.hostEmail, "FINAL", 1, T.finalMail(event, buildFinalReport(event, guests)), null, now));

  event.status = "CLOSED";
  event.closedAt = iso(now);
}

async function drainOutbox(
  deps: Deps,
  event: EventRow,
  guests: GuestRow[],
  outbox: OutboxRow[],
  inbound: InboundRow[],
  now: Date,
) {
  if (!deps.mailer) return 0;
  const batch = deps.sendBatch ?? 25;
  const started = Date.now();
  const byId = new Map(guests.map((g) => [g.id, g]));
  const allowed = new Set([event.hostEmail, ...guests.map((g) => g.email)]);
  const pending = outbox
    .filter((o) => o.status === "PENDING")
    .sort((a, b) => PRIORITY[a.kind] - PRIORITY[b.kind] || a.createdAt.localeCompare(b.createdAt));

  let sent = 0;
  for (const o of pending) {
    if (sent >= batch || Date.now() - started > 40_000) break;

    // Hard guarantee: only roster guests and the host can ever receive mail (never the caterer).
    if (!allowed.has(o.toEmail)) {
      o.status = "FAILED";
      o.error = "blocked: recipient is not on the guest list or the host";
      await deps.store.updateOutbox(o);
      continue;
    }
    const g = o.guestId ? byId.get(o.guestId) : undefined;
    const toGuest = o.kind !== "FINAL" && o.kind !== "ESCALATION";
    if (toGuest && g && o.kind !== "INVITE" && !canEmail(g)) {
      o.status = "FAILED";
      o.error = "suppressed: guest declined, opted out or is unreachable";
      await deps.store.updateOutbox(o);
      continue;
    }
    if (o.kind === "REMINDER" && g && (g.replied || (event.closesAt && now.getTime() >= Date.parse(event.closesAt)))) {
      o.status = "FAILED";
      o.error = "suppressed: guest replied or window closed before the reminder went out";
      await deps.store.updateOutbox(o);
      continue;
    }

    // The window starts with the first email actually sent.
    if (o.kind === "INVITE" && !event.t0) {
      event.t0 = iso(now);
      event.closesAt = addMin(event.t0, event.windowMin);
      await deps.store.saveEvent(event);
    }
    const body = o.body.split(T.CLOSES_AT_TOKEN).join(T.fmtIst(event.closesAt));

    // Guest emails go out as replies inside the guest's one thread: reply to the
    // guest's latest message (or our latest email), and reference the whole thread.
    let inReplyTo = o.inReplyTo;
    let references: string[] = inReplyTo ? [inReplyTo] : [];
    if (toGuest && g && o.kind !== "INVITE") {
      const thread = [
        ...outbox
          .filter((x) => x.guestId === g.id && x.status === "SENT" && x.messageId && x.kind !== "ESCALATION")
          .map((x) => ({ id: x.messageId as string, at: x.sentAt ?? x.createdAt })),
        ...inbound
          .filter((m) => m.guestId === g.id && !m.isAuto && m.note !== "bounce")
          .map((m) => ({ id: m.messageId, at: m.receivedAt })),
      ].sort((a, b) => a.at.localeCompare(b.at));
      inReplyTo = inReplyTo ?? thread[thread.length - 1]?.id ?? null;
      references = [...new Set([...thread.map((t) => t.id), ...(inReplyTo ? [inReplyTo] : [])])].slice(-15);
    }

    try {
      const res = await deps.mailer.send({
        to: o.toEmail,
        subject: o.subject,
        text: body,
        inReplyTo,
        references,
        kind: o.kind,
      });
      o.status = "SENT";
      o.messageId = res.messageId;
      o.sentAt = iso(nowOf(deps));
      o.body = body;
      o.error = null;
      if (o.kind === "INVITE" && g) g.inviteSentAt = o.sentAt;
      sent++;
    } catch (err) {
      o.attempts++;
      o.error = (err as Error).message.slice(0, 300);
      if (o.attempts >= MAX_SEND_ATTEMPTS) {
        o.status = "FAILED";
        if (o.kind === "INVITE" && g) g.unreachable = true;
      }
    }
    await deps.store.updateOutbox(o);
  }
  return sent;
}
