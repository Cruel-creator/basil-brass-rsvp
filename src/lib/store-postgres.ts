// Postgres implementation of Store. Rows are kept as JSONB documents with a few
// indexed columns for lookups, which keeps the mapping simple and robust.

import postgres from "postgres";
import { ACTIVE_AFTER_CLOSE_MS, dedupeKey, type EventBundle, type Store } from "./store";
import type { EventRow, GuestRow, InboundRow, OutboxRow } from "./types";

export const SCHEMA_SQL = `
create table if not exists bb_events (
  id text primary key,
  code text not null,
  status text not null,
  created_at timestamptz not null,
  data jsonb not null
);
create index if not exists bb_events_status on bb_events(status);
create table if not exists bb_guests (
  id text primary key,
  event_id text not null references bb_events(id) on delete cascade,
  email text not null,
  roster_order int not null,
  data jsonb not null
);
create index if not exists bb_guests_event on bb_guests(event_id);
create index if not exists bb_guests_email on bb_guests(email);
create table if not exists bb_outbox (
  id text primary key,
  event_id text not null references bb_events(id) on delete cascade,
  dedupe_key text not null unique,
  message_id text,
  created_at timestamptz not null,
  data jsonb not null
);
create index if not exists bb_outbox_event on bb_outbox(event_id);
create index if not exists bb_outbox_msgid on bb_outbox(message_id);
create table if not exists bb_inbound (
  id text primary key,
  message_id text not null unique,
  event_id text,
  received_at timestamptz not null,
  data jsonb not null
);
create index if not exists bb_inbound_event on bb_inbound(event_id);
create table if not exists bb_locks (
  key text primary key,
  until timestamptz not null
);
`;

type Sql = ReturnType<typeof postgres>;

let shared: Sql | null = null;
let schemaReady: Promise<void> | null = null;

export class PostgresStore implements Store {
  private sql: Sql;

  constructor(url: string) {
    if (!shared) {
      shared = postgres(url, {
        max: 3,
        idle_timeout: 20,
        connect_timeout: 15,
        prepare: false, // works behind poolers (Neon/Supabase)
        onnotice: () => {},
      });
    }
    this.sql = shared;
  }

  async init() {
    if (!schemaReady) {
      schemaReady = this.sql.unsafe(SCHEMA_SQL).then(() => undefined);
      schemaReady.catch(() => {
        schemaReady = null; // allow retry on next request
      });
    }
    await schemaReady;
  }

  private j(v: unknown) {
    return this.sql.json(v as postgres.JSONValue);
  }

  async createEvent(event: EventRow, guests: GuestRow[], outbox: OutboxRow[]) {
    await this.sql.begin(async (tx) => {
      await tx`insert into bb_events (id, code, status, created_at, data)
               values (${event.id}, ${event.eventCode}, ${event.status}, ${event.createdAt}, ${this.j(event)})`;
      for (const g of guests) {
        await tx`insert into bb_guests (id, event_id, email, roster_order, data)
                 values (${g.id}, ${g.eventId}, ${g.email}, ${g.rosterOrder}, ${this.j(g)})`;
      }
      for (const o of outbox) {
        await tx`insert into bb_outbox (id, event_id, dedupe_key, message_id, created_at, data)
                 values (${o.id}, ${o.eventId}, ${dedupeKey(o)}, ${o.messageId}, ${o.createdAt}, ${this.j(o)})
                 on conflict (dedupe_key) do nothing`;
      }
    });
  }

  async findRunningByCode(code: string) {
    const rows = await this.sql`select data from bb_events where lower(code) = lower(${code}) and status = 'RUNNING' limit 1`;
    return rows.length ? (rows[0].data as EventRow) : null;
  }

  async listEvents(limit: number) {
    const rows = await this.sql`select data from bb_events order by created_at desc limit ${limit}`;
    return rows.map((r) => r.data as EventRow);
  }

  async listActiveEventIds(now: Date) {
    const cutoff = new Date(now.getTime() - ACTIVE_AFTER_CLOSE_MS).toISOString();
    const rows = await this.sql`
      select id from bb_events
      where status = 'RUNNING' or (data->>'closedAt' is not null and (data->>'closedAt')::timestamptz > ${cutoff})`;
    return rows.map((r) => r.id as string);
  }

  async hasInbound(messageId: string) {
    const rows = await this.sql`select 1 from bb_inbound where message_id = ${messageId} limit 1`;
    return rows.length > 0;
  }

  async loadBundle(eventId: string): Promise<EventBundle | null> {
    const ev = await this.sql`select data from bb_events where id = ${eventId}`;
    if (!ev.length) return null;
    const [g, o, i] = await Promise.all([
      this.sql`select data from bb_guests where event_id = ${eventId} order by roster_order`,
      this.sql`select data from bb_outbox where event_id = ${eventId} order by created_at, id`,
      this.sql`select data from bb_inbound where event_id = ${eventId} order by received_at`,
    ]);
    return {
      event: ev[0].data as EventRow,
      guests: g.map((r) => r.data as GuestRow),
      outbox: o.map((r) => r.data as OutboxRow),
      inbound: i.map((r) => r.data as InboundRow),
    };
  }

  async saveEvent(e: EventRow) {
    await this.sql`update bb_events set status = ${e.status}, data = ${this.j(e)} where id = ${e.id}`;
  }

  async saveGuests(gs: GuestRow[]) {
    if (!gs.length) return;
    await this.sql.begin(async (tx) => {
      for (const g of gs) await tx`update bb_guests set data = ${this.j(g)} where id = ${g.id}`;
    });
  }

  async addOutbox(rows: OutboxRow[]) {
    for (const o of rows) {
      await this.sql`insert into bb_outbox (id, event_id, dedupe_key, message_id, created_at, data)
                     values (${o.id}, ${o.eventId}, ${dedupeKey(o)}, ${o.messageId}, ${o.createdAt}, ${this.j(o)})
                     on conflict (dedupe_key) do nothing`;
    }
  }

  async updateOutbox(o: OutboxRow) {
    await this.sql`update bb_outbox set message_id = ${o.messageId}, data = ${this.j(o)} where dedupe_key = ${dedupeKey(o)}`;
  }

  async tryLock(key: string, now: Date, ttlMs: number) {
    const until = new Date(now.getTime() + ttlMs).toISOString();
    const rows = await this.sql`
      insert into bb_locks (key, until) values (${key}, ${until})
      on conflict (key) do update set until = excluded.until where bb_locks.until < ${now.toISOString()}
      returning key`;
    return rows.length > 0;
  }

  async unlock(key: string) {
    await this.sql`delete from bb_locks where key = ${key}`;
  }

  async insertInbound(row: InboundRow) {
    const rows = await this.sql`
      insert into bb_inbound (id, message_id, event_id, received_at, data)
      values (${row.id}, ${row.messageId}, ${row.eventId}, ${row.receivedAt}, ${this.j(row)})
      on conflict (message_id) do nothing returning id`;
    return rows.length > 0;
  }

  async updateInbound(row: InboundRow) {
    await this.sql`update bb_inbound set event_id = ${row.eventId}, data = ${this.j(row)} where message_id = ${row.messageId}`;
  }

  async findOutboxByMessageIds(ids: string[]) {
    if (!ids.length) return null;
    const rows = await this.sql`select data from bb_outbox where message_id in ${this.sql(ids)} limit 1`;
    return rows.length ? (rows[0].data as OutboxRow) : null;
  }

  async findRunningGuestsByEmail(email: string) {
    const rows = await this.sql`
      select g.data as g, e.data as e from bb_guests g join bb_events e on e.id = g.event_id
      where g.email = ${email} and e.status = 'RUNNING'`;
    return rows.map((r) => ({ event: r.e as EventRow, guest: r.g as GuestRow }));
  }
}
