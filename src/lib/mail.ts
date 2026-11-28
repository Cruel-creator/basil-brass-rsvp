// Mail transport: send via SMTP, read replies via IMAP. Fakes for tests.

import { randomUUID } from "node:crypto";
import nodemailer, { type Transporter } from "nodemailer";
import type { IncomingMail } from "./types";
import { normaliseMessageId } from "./mailtext";

export interface OutgoingMail {
  to: string;
  subject: string;
  text: string;
  inReplyTo?: string | null;
  references?: string[];
  /** Internal email type (INVITE, REMINDER...), sent as an X-BB-Kind header for debugging. */
  kind?: string;
}

export interface Mailer {
  readonly fromAddress: string;
  send(m: OutgoingMail): Promise<{ messageId: string }>;
}

export interface Inbox {
  /**
   * Returns messages received since `since` that `isKnown` does not already know about.
   * Messages are matched by Message-ID, so reading the same mail twice is harmless.
   */
  fetchSince(since: Date, isKnown: (messageId: string) => Promise<boolean>, limit: number): Promise<IncomingMail[]>;
}

// ---------------------------------------------------------------- SMTP

export class SmtpMailer implements Mailer {
  private transport: Transporter;
  readonly fromAddress: string;
  private fromName: string;

  constructor(opts: { host: string; port: number; user: string; pass: string; fromName: string }) {
    this.transport = nodemailer.createTransport({
      host: opts.host,
      port: opts.port,
      secure: opts.port === 465,
      auth: { user: opts.user, pass: opts.pass },
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 20_000,
    });
    this.fromAddress = opts.user.toLowerCase();
    this.fromName = opts.fromName;
  }

  async send(m: OutgoingMail) {
    const domain = this.fromAddress.split("@")[1] || "basilbrass.local";
    const messageId = `<${randomUUID()}@${domain}>`;
    const info = await this.transport.sendMail({
      from: { name: this.fromName, address: this.fromAddress },
      to: m.to,
      subject: m.subject,
      text: m.text,
      messageId,
      inReplyTo: m.inReplyTo ?? undefined,
      references: m.references?.length ? m.references : undefined,
      headers: m.kind ? { "X-BB-Kind": m.kind } : undefined,
    });
    return { messageId: normaliseMessageId(info.messageId) ?? messageId };
  }
}

// ---------------------------------------------------------------- IMAP

export class ImapInbox implements Inbox {
  constructor(
    private opts: { host: string; port: number; user: string; pass: string },
  ) {}

  async fetchSince(since: Date, isKnown: (id: string) => Promise<boolean>, limit: number): Promise<IncomingMail[]> {
    const { ImapFlow } = await import("imapflow");
    const { simpleParser } = await import("mailparser");
    const client = new ImapFlow({
      host: this.opts.host,
      port: this.opts.port,
      secure: this.opts.port === 993,
      auth: { user: this.opts.user, pass: this.opts.pass },
      logger: false,
    });
    const out: IncomingMail[] = [];
    await client.connect();
    try {
      const lock = await client.getMailboxLock("INBOX");
      try {
        // IMAP SINCE is day-granular, so filter by exact arrival time below.
        const found = await client.search({ since }, { uid: true });
        const uids = Array.isArray(found) ? found : [];
        if (!uids.length) return out;

        // First pass: envelopes + arrival time only. Keep mail that arrived after
        // `since` and that we haven't stored yet, newest first (a busy inbox must
        // never delay a fresh RSVP behind older mail).
        const candidates: { uid: number; id: string }[] = [];
        for await (const msg of client.fetch(uids, { envelope: true, uid: true, internalDate: true }, { uid: true })) {
          const at = msg.internalDate instanceof Date ? msg.internalDate : msg.envelope?.date;
          if (at && at < since) continue;
          candidates.push({ uid: msg.uid, id: normaliseMessageId(msg.envelope?.messageId) ?? `<uid-${msg.uid}@imap>` });
        }
        candidates.sort((a, b) => b.uid - a.uid);
        const wanted: number[] = [];
        for (const c of candidates) {
          if (wanted.length >= limit) break;
          if (!(await isKnown(c.id))) wanted.push(c.uid);
        }
        if (!wanted.length) return out;

        for await (const msg of client.fetch(wanted, { source: true, uid: true, internalDate: true }, { uid: true })) {
          if (!msg.source) continue;
          const p = await simpleParser(msg.source);
          const headers: Record<string, string> = {};
          for (const [k, v] of p.headers) headers[k.toLowerCase()] = typeof v === "string" ? v : JSON.stringify(v);
          const refs = Array.isArray(p.references) ? p.references : p.references ? [p.references] : [];
          const fromAddr = p.from?.value?.[0]?.address?.toLowerCase() ?? "";
          if (fromAddr === this.opts.user.toLowerCase()) continue; // our own mail
          out.push({
            messageId: normaliseMessageId(p.messageId) ?? `<uid-${msg.uid}@imap>`,
            inReplyTo: normaliseMessageId(p.inReplyTo ?? null),
            references: refs.map((r) => normaliseMessageId(r)).filter((r): r is string => !!r),
            fromEmail: fromAddr,
            subject: p.subject ?? "",
            text: p.text ?? "",
            receivedAt: (msg.internalDate instanceof Date ? msg.internalDate : p.date) ?? new Date(),
            headers,
          });
        }
      } finally {
        lock.release();
      }
    } finally {
      await client.logout().catch(() => {});
    }
    return out;
  }
}

// ---------------------------------------------------------------- Fakes (tests / demo)

export class FakeMailer implements Mailer {
  readonly fromAddress = "rsvp@basilbrass.test";
  sent: (OutgoingMail & { messageId: string; at: number })[] = [];
  failNext = 0;
  async send(m: OutgoingMail) {
    if (this.failNext > 0) {
      this.failNext--;
      throw new Error("SMTP temporarily unavailable");
    }
    const messageId = `<${randomUUID()}@basilbrass.test>`;
    this.sent.push({ ...m, messageId, at: Date.now() });
    return { messageId };
  }
}

export class FakeInbox implements Inbox {
  queue: IncomingMail[] = [];
  push(m: Partial<IncomingMail> & { fromEmail: string; text: string; receivedAt: Date }) {
    this.queue.push({
      messageId: m.messageId ?? `<${randomUUID()}@guest.test>`,
      inReplyTo: m.inReplyTo ?? null,
      references: m.references ?? [],
      subject: m.subject ?? "Re: RSVP",
      headers: m.headers ?? {},
      ...m,
    } as IncomingMail);
  }
  async fetchSince(since: Date, isKnown: (id: string) => Promise<boolean>, limit: number) {
    const out: IncomingMail[] = [];
    for (const m of this.queue) {
      if (m.receivedAt < since) continue;
      if (await isKnown(m.messageId)) continue;
      out.push(m);
      if (out.length >= limit) break;
    }
    return out;
  }
}
