// Shared domain types for the RSVP engine.

export type EventStatus = "RUNNING" | "CLOSED";

/** Where a guest stands in the RSVP conversation (before seat allocation). */
export type Rsvp =
  | "PENDING" // no real reply yet
  | "YES" // clear yes, waiting for seat allocation at close
  | "NO" // declined (or opted out without saying yes)
  | "CLARIFYING" // sent the one clarifying email, waiting
  | "NOT_ATTENDING"; // still unclear after clarification

export type FinalStatus = "ATTENDING" | "DECLINED" | "WAITLISTED" | "NO_REPLY";

export type OutboxKind =
  | "INVITE"
  | "REMINDER"
  | "CLARIFY"
  | "ACK"
  | "CONFIRM"
  | "WAITLIST"
  | "FINAL"
  | "ESCALATION";

export interface DietaryItem {
  who: "guest" | "plus_one";
  requirement: string;
}

export interface EventRow {
  id: string;
  eventCode: string;
  name: string;
  capacity: number;
  hostEmail: string;
  gapMin: number;
  windowMin: number;
  status: EventStatus;
  t0: string | null; // first invite actually sent
  closesAt: string | null;
  closedAt: string | null;
  warnings: string[];
  notes: string[];
  createdAt: string;
  /** When the final headcount was written to the Google Sheet (null = not yet / not configured). */
  sheetSyncedAt?: string | null;
  sheetError?: string | null;
}

export interface GuestRow {
  id: string;
  eventId: string;
  guestCode: string;
  name: string;
  email: string;
  vip: boolean;
  rosterOrder: number;
  rsvp: Rsvp;
  replied: boolean; // any real (non-auto) reply received
  remindersSent: number;
  clarifySent: boolean;
  optedOut: boolean;
  unreachable: boolean;
  plusOnes: number;
  plusOnesAssumed: boolean;
  dietary: DietaryItem[];
  decidedAt: string | null; // reply-order timestamp for seat allocation
  lastReplyAt: string | null;
  inviteSentAt: string | null;
  finalStatus: FinalStatus | null;
  finalCount: number | null;
}

export interface OutboxRow {
  id: string;
  eventId: string;
  guestId: string | null; // null = host email
  toEmail: string;
  kind: OutboxKind;
  seq: number;
  subject: string;
  body: string;
  inReplyTo: string | null;
  status: "PENDING" | "SENT" | "FAILED";
  attempts: number;
  messageId: string | null;
  sentAt: string | null;
  error: string | null;
  createdAt: string;
}

export interface InboundRow {
  id: string;
  messageId: string;
  eventId: string | null;
  guestId: string | null;
  fromEmail: string;
  subject: string;
  bodyText: string;
  receivedAt: string;
  isAuto: boolean;
  classification: ParsedReply | null;
  processed: boolean;
  note: string | null;
}

export interface ParsedReply {
  intent: "yes" | "no" | "maybe" | "unclear";
  plusOnes: number | null;
  plusOnesAmbiguous: boolean;
  /** True when the text actually states a number of guests (or "alone"), as opposed to defaulting to 0. */
  plusOnesMentioned: boolean;
  dietary: DietaryItem[];
  optOut: boolean;
  confidence: number;
  source: "llm" | "keywords";
}

/** Raw message as it comes off the mailbox. */
export interface IncomingMail {
  messageId: string;
  inReplyTo: string | null;
  references: string[];
  fromEmail: string;
  subject: string;
  text: string;
  receivedAt: Date;
  headers: Record<string, string>;
}
