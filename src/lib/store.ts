// Persistence interface + an in-memory implementation (used by tests and local demos).

import type { EventRow, GuestRow, InboundRow, OutboxRow } from "./types";

export interface EventBundle {
  event: EventRow;
  guests: GuestRow[];
  outbox: OutboxRow[];
  inbound: InboundRow[];
}

export interface Store {
  init(): Promise<void>;
  createEvent(event: EventRow, guests: GuestRow[], outbox: OutboxRow[]): Promise<void>;
  findRunningByCode(code: string): Promise<EventRow | null>;
  listEvents(limit: number): Promise<EventRow[]>;
  /** RUNNING events, plus recently closed ones (they may still have close emails to send). */
  listActiveEventIds(now: Date): Promise<string[]>;
  hasInbound(messageId: string): Promise<boolean>;
  loadBundle(eventId: string): Promise<EventBundle | null>;
  saveEvent(e: EventRow): Promise<void>;
  saveGuests(gs: GuestRow[]): Promise<void>;
  /** Inserts rows; silently skips any whose dedupe key already exists (idempotency). */
  addOutbox(rows: OutboxRow[]): Promise<void>;
  updateOutbox(row: OutboxRow): Promise<void>;
  tryLock(key: string, now: Date, ttlMs: number): Promise<boolean>;
  unlock(key: string): Promise<void>;
  /** Returns false if a message with the same Message-ID was already stored. */
  insertInbound(row: InboundRow): Promise<boolean>;
  updateInbound(row: InboundRow): Promise<void>;
  findOutboxByMessageIds(ids: string[]): Promise<OutboxRow | null>;
  findRunningGuestsByEmail(email: string): Promise<{ event: EventRow; guest: GuestRow }[]>;
}

export const dedupeKey = (r: Pick<OutboxRow, "eventId" | "guestId" | "kind" | "seq">) =>
  `${r.eventId}|${r.guestId ?? "HOST"}|${r.kind}|${r.seq}`;

const clone = <T>(v: T): T => structuredClone(v);

/** How long after closing an event keeps being ticked (to finish sending close emails). */
export const ACTIVE_AFTER_CLOSE_MS = 6 * 60 * 60 * 1000;

export class MemoryStore implements Store {
  events = new Map<string, EventRow>();
  guests = new Map<string, GuestRow>();
  outbox = new Map<string, OutboxRow>(); // by dedupe key
  inbound = new Map<string, InboundRow>(); // by message id
  locks = new Map<string, number>();

  async init() {}

  async createEvent(event: EventRow, guests: GuestRow[], outbox: OutboxRow[]) {
    this.events.set(event.id, clone(event));
    for (const g of guests) this.guests.set(g.id, clone(g));
    await this.addOutbox(outbox);
  }

  async findRunningByCode(code: string) {
    for (const e of this.events.values())
      if (e.status === "RUNNING" && e.eventCode.toLowerCase() === code.toLowerCase()) return clone(e);
    return null;
  }

  async listEvents(limit: number) {
    return [...this.events.values()]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit)
      .map(clone);
  }

  async listActiveEventIds(now: Date) {
    const cutoff = now.getTime() - ACTIVE_AFTER_CLOSE_MS;
    return [...this.events.values()]
      .filter((e) => e.status === "RUNNING" || (e.closedAt && Date.parse(e.closedAt) > cutoff))
      .map((e) => e.id);
  }

  async hasInbound(messageId: string) {
    return this.inbound.has(messageId);
  }

  async loadBundle(eventId: string): Promise<EventBundle | null> {
    const event = this.events.get(eventId);
    if (!event) return null;
    return {
      event: clone(event),
      guests: [...this.guests.values()].filter((g) => g.eventId === eventId).sort((a, b) => a.rosterOrder - b.rosterOrder).map(clone),
      outbox: [...this.outbox.values()].filter((o) => o.eventId === eventId).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map(clone),
      inbound: [...this.inbound.values()].filter((i) => i.eventId === eventId).sort((a, b) => a.receivedAt.localeCompare(b.receivedAt)).map(clone),
    };
  }

  async saveEvent(e: EventRow) {
    this.events.set(e.id, clone(e));
  }

  async saveGuests(gs: GuestRow[]) {
    for (const g of gs) this.guests.set(g.id, clone(g));
  }

  async addOutbox(rows: OutboxRow[]) {
    for (const r of rows) {
      const k = dedupeKey(r);
      if (!this.outbox.has(k)) this.outbox.set(k, clone(r));
    }
  }

  async updateOutbox(row: OutboxRow) {
    this.outbox.set(dedupeKey(row), clone(row));
  }

  async tryLock(key: string, now: Date, ttlMs: number) {
    const until = this.locks.get(key);
    if (until !== undefined && until > now.getTime()) return false;
    this.locks.set(key, now.getTime() + ttlMs);
    return true;
  }

  async unlock(key: string) {
    this.locks.delete(key);
  }

  async insertInbound(row: InboundRow) {
    if (this.inbound.has(row.messageId)) return false;
    this.inbound.set(row.messageId, clone(row));
    return true;
  }

  async updateInbound(row: InboundRow) {
    this.inbound.set(row.messageId, clone(row));
  }

  async findOutboxByMessageIds(ids: string[]) {
    const set = new Set(ids);
    for (const o of this.outbox.values()) if (o.messageId && set.has(o.messageId)) return clone(o);
    return null;
  }

  async findRunningGuestsByEmail(email: string) {
    const out: { event: EventRow; guest: GuestRow }[] = [];
    for (const g of this.guests.values()) {
      if (g.email !== email) continue;
      const e = this.events.get(g.eventId);
      if (e && e.status === "RUNNING") out.push({ event: clone(e), guest: clone(g) });
    }
    return out;
  }
}
