import { describe, expect, it } from "vitest";
import { createEventFromUpload, tick, type Deps } from "@/lib/engine";
import { FakeInbox, FakeMailer } from "@/lib/mail";
import { MemoryStore } from "@/lib/store";
import { buildWorkbook, type TemplateEvent, type TemplateGuest } from "@/lib/template-xlsx";

const HOST = "host@agency.test";
const EVENT: TemplateEvent = {
  event_id: "EV-01",
  event_name: "Annual Client Dinner",
  venue_capacity: 6,
  host_email: HOST,
  reminder_gap_minutes: 15,
  rsvp_window_minutes: 45,
};

function harness(start = new Date("2026-12-01T10:00:00Z")) {
  let now = start.getTime();
  const store = new MemoryStore();
  const mailer = new FakeMailer();
  const inbox = new FakeInbox();
  const deps: Deps = { store, mailer, inbox, parser: null, now: () => new Date(now) };
  return {
    deps,
    store,
    mailer,
    inbox,
    advance: (min: number) => (now += min * 60_000),
    at: () => new Date(now),
    sentTo: (email: string) => mailer.sent.filter((m) => m.to === email),
    reply: (email: string, text: string, inReplyTo?: string) =>
      inbox.push({ fromEmail: email, text, receivedAt: new Date(now), inReplyTo: inReplyTo ?? null, subject: "Re: [EV-01] You're invited" }),
  };
}

const g = (id: string, vip = "No"): TemplateGuest => ({
  guest_id: id,
  name: `Guest ${id}`,
  email: `${id.toLowerCase()}@guest.test`,
  vip,
});

describe("validation: nothing goes to guests on a bad file", () => {
  const cases: [string, () => Promise<Buffer>, RegExp][] = [
    ["missing Guests sheet", () => buildWorkbook([g("G001")], EVENT, { omitGuests: true }), /Missing sheet "Guests"/],
    ["missing Event sheet", () => buildWorkbook([g("G001")], EVENT, { omitEvent: true }), /Missing sheet "Event"/],
    ["empty guest list", () => buildWorkbook([], EVENT), /guest list is empty/],
    ["guest with no email", () => buildWorkbook([{ ...g("G001"), email: "" }], EVENT), /missing email/],
    ["no host email", () => buildWorkbook([g("G001")], { ...EVENT, host_email: "" }), /missing host_email/],
    ["bad capacity", () => buildWorkbook([g("G001")], { ...EVENT, venue_capacity: "sixty" }), /venue_capacity/],
    ["duplicate guest ids", () => buildWorkbook([g("G001"), { ...g("G001"), email: "x@guest.test" }], EVENT), /duplicate guest_id/],
    ["two event rows", () => buildWorkbook([g("G001")], EVENT, { extraEventRows: [EVENT] }), /exactly one event row/],
    ["bad vip value", () => buildWorkbook([{ ...g("G001"), vip: "maybe" }], EVENT), /vip must be Yes or No/],
  ];
  for (const [name, make, re] of cases) {
    it(name, async () => {
      const h = harness();
      const r = await createEventFromUpload(h.deps, await make(), "roster.xlsx");
      expect(r.ok).toBe(false);
      expect(r.errors.join("\n")).toMatch(re);
      // Only the host (if reachable) gets a rejection; no guest is emailed.
      expect(h.mailer.sent.every((m) => m.to === HOST)).toBe(true);
      expect(h.store.events.size).toBe(0);
    });
  }

  it("rejects a non-xlsx file without crashing", async () => {
    const h = harness();
    const r = await createEventFromUpload(h.deps, Buffer.from("guest_id,name\nG001,A"), "roster.csv");
    expect(r.ok).toBe(false);
    expect(h.mailer.sent.length).toBe(0);
  });

  it("rejects a corrupted xlsx without crashing", async () => {
    const h = harness();
    const r = await createEventFromUpload(h.deps, Buffer.from("not really a zip"), "roster.xlsx");
    expect(r.ok).toBe(false);
    expect(r.errors[0]).toMatch(/could not be read/);
  });

  it("emails the host when the file is bad but the host email is valid", async () => {
    const h = harness();
    await createEventFromUpload(h.deps, await buildWorkbook([], EVENT), "roster.xlsx");
    expect(h.sentTo(HOST)).toHaveLength(1);
    expect(h.sentTo(HOST)[0].subject).toBe("[EV-01] Upload rejected");
  });
});

describe("full run", () => {
  it("handles the whole lifecycle and produces the exact report", async () => {
    const h = harness();
    const guests = [
      g("G001", "Yes"), // VIP, yes + wife (2 seats)
      g("G002"), // declines
      g("G003"), // yes, alone, replies early
      g("G004", "Yes"), // VIP, never replies -> escalation
      g("G005"), // maybe -> clarify -> still maybe -> DECLINED
      g("G006"), // maybe -> clarify -> yes +1
      g("G007"), // yes +2 late -> waitlisted
      g("G008"), // opts out
      g("G009"), // declines then changes mind (seat available? no -> waitlist)
      g("G010"), // never replies (non-VIP)
    ];
    const r = await createEventFromUpload(h.deps, await buildWorkbook(guests, EVENT), "roster.xlsx");
    expect(r.ok).toBe(true);

    // All invites go out on upload, every subject tagged.
    const invites = h.mailer.sent.filter((m) => m.subject.startsWith("[EV-01] You're invited"));
    expect(invites).toHaveLength(10);
    expect(invites[0].text).not.toContain("{{CLOSES_AT}}");

    h.advance(1);
    h.reply("g001@guest.test", "Yes! I'll come with my wife. She is vegetarian.");
    h.reply("g002@guest.test", "Sorry, I can't make it.");
    h.reply("g003@guest.test", "Yes, coming alone. Jain food please.");
    h.reply("g005@guest.test", "Maybe, let me check my calendar.");
    h.reply("g006@guest.test", "Not sure yet");
    h.reply("g008@guest.test", "Please stop emailing me.");
    h.reply("g009@guest.test", "I won't be able to attend, sorry.");
    await tick(h.deps);

    // Clarifications: exactly one each for G005 and G006.
    expect(h.sentTo("g005@guest.test").filter((m) => m.subject.includes("Quick question"))).toHaveLength(1);
    expect(h.sentTo("g006@guest.test").filter((m) => m.subject.includes("Quick question"))).toHaveLength(1);

    h.advance(5);
    h.reply("g005@guest.test", "Still not sure, maybe.");
    h.reply("g006@guest.test", "Yes, I will attend with 1 colleague.");
    await tick(h.deps);
    // No second clarification for G005.
    expect(h.sentTo("g005@guest.test").filter((m) => m.subject.includes("Quick question"))).toHaveLength(1);

    // T+15: first reminder to non-repliers only (G004, G007, G010).
    h.advance(10);
    await tick(h.deps);
    const reminded = (e: string) => h.sentTo(e).filter((m) => m.subject.includes("Reminder")).length;
    expect(reminded("g004@guest.test")).toBe(1);
    expect(reminded("g007@guest.test")).toBe(1);
    expect(reminded("g010@guest.test")).toBe(1);
    expect(reminded("g001@guest.test")).toBe(0);
    expect(reminded("g002@guest.test")).toBe(0);
    expect(reminded("g008@guest.test")).toBe(0);

    // G007 replies yes + 2 (3 seats). G009 changes their mind.
    h.advance(5);
    h.reply("g007@guest.test", "Yes, bringing 2 people.");
    h.reply("g009@guest.test", "Actually my plans changed, yes I can come now!");
    await tick(h.deps);

    // T+30: second reminder for G004, G010 only. Ticking again must not add a third.
    h.advance(10);
    await tick(h.deps);
    h.advance(1);
    await tick(h.deps);
    expect(reminded("g004@guest.test")).toBe(2);
    expect(reminded("g010@guest.test")).toBe(2);
    expect(reminded("g007@guest.test")).toBe(1);

    // Close at T+45.
    h.advance(15);
    await tick(h.deps);

    const ev = [...h.store.events.values()][0];
    expect(ev.status).toBe("CLOSED");

    const finals = h.sentTo(HOST).filter((m) => m.subject === "[EV-01] Final headcount");
    expect(finals).toHaveLength(1);
    const report = finals[0].text;
    // capacity 6: VIP G001 (2) first, then reply order: G003 (1, t+1), G006 (2, t+6) = 5 used;
    // G007 (3, t+21) does not fit; G009 (1, t+21, changed mind) fits -> 6.
    expect(report).toContain("G001 | ATTENDING | 2");
    expect(report).toContain("G002 | DECLINED | 0");
    expect(report).toContain("G003 | ATTENDING | 1");
    expect(report).toContain("G004 | NO_REPLY | 0");
    expect(report).toContain("G005 | DECLINED | 0");
    expect(report).toContain("G006 | ATTENDING | 2");
    expect(report).toContain("G007 | WAITLISTED | 0");
    expect(report).toContain("G008 | DECLINED | 0");
    expect(report).toContain("G009 | ATTENDING | 1");
    expect(report).toContain("G010 | NO_REPLY | 0");
    expect(report).toContain("Total headcount: 6");
    expect(report).toContain("Vegetarian: 1");
    expect(report).toContain("Jain: 1");
    // Guest lines are in roster order.
    expect(report.indexOf("G001 |")).toBeLessThan(report.indexOf("G010 |"));

    // Escalation for the silent VIP only.
    const esc = h.sentTo(HOST).filter((m) => m.subject.includes("ESCALATION"));
    expect(esc.map((m) => m.subject)).toEqual(["[EV-01] ESCALATION [G004]"]);

    // Waitlist notice is clear.
    const wl = h.sentTo("g007@guest.test").filter((m) => m.subject === "[EV-01] You're on the waitlist");
    expect(wl).toHaveLength(1);
    expect(wl[0].text).toMatch(/WAITLIST/);

    // Never email decliners / opt-outs after their reply.
    const after = (e: string) => h.sentTo(e).filter((m) => !m.subject.includes("You're invited"));
    expect(after("g002@guest.test")).toHaveLength(0);
    expect(after("g008@guest.test")).toHaveLength(0);
    expect(after("g005@guest.test").every((m) => m.subject.includes("Quick question"))).toBe(true);

    // Every email starts with the event tag; nobody outside roster + host was emailed.
    const allowed = new Set([HOST, ...guests.map((x) => x.email)]);
    for (const m of h.mailer.sent) {
      expect(m.subject.startsWith("[EV-01]")).toBe(true);
      expect(allowed.has(m.to)).toBe(true);
    }
    // Per-guest caps.
    for (const x of guests) {
      const s = h.sentTo(x.email);
      expect(s.filter((m) => m.subject.includes("You're invited")).length).toBe(1);
      expect(s.filter((m) => m.subject.includes("Reminder")).length).toBeLessThanOrEqual(2);
      expect(s.filter((m) => m.subject.includes("Quick question")).length).toBeLessThanOrEqual(1);
    }

    // More ticks after close send nothing new.
    const count = h.mailer.sent.length;
    h.advance(5);
    h.reply("g010@guest.test", "Yes coming!");
    await tick(h.deps);
    expect(h.mailer.sent.length).toBe(count);
  });

  it("ignores out-of-office replies (reminders continue)", async () => {
    const h = harness();
    await createEventFromUpload(h.deps, await buildWorkbook([g("G001")], EVENT), "r.xlsx");
    h.advance(1);
    h.inbox.push({
      fromEmail: "g001@guest.test",
      text: "I am out of the office until Monday.",
      subject: "Automatic reply: [EV-01] You're invited",
      headers: { "auto-submitted": "auto-replied" },
      receivedAt: h.at(),
    });
    await tick(h.deps);
    h.advance(15);
    await tick(h.deps);
    expect(h.sentTo("g001@guest.test").filter((m) => m.subject.includes("Reminder"))).toHaveLength(1);
  });

  it("VIPs get seats before earlier non-VIP replies when full", async () => {
    const h = harness();
    await createEventFromUpload(
      h.deps,
      await buildWorkbook([g("G001"), g("G002", "Yes")], { ...EVENT, venue_capacity: 2 }),
      "r.xlsx",
    );
    h.advance(1);
    h.reply("g001@guest.test", "Yes, coming with my husband.");
    h.advance(1);
    h.reply("g002@guest.test", "Yes, I'll be there with my wife.");
    await tick(h.deps);
    h.advance(50);
    await tick(h.deps);
    const report = h.sentTo(HOST).find((m) => m.subject.endsWith("Final headcount"))!.text;
    expect(report).toContain("G001 | WAITLISTED | 0");
    expect(report).toContain("G002 | ATTENDING | 2");
    expect(report).toContain("Total headcount: 2");
  });

  it("does not double-send when two ticks overlap", async () => {
    const h = harness();
    await createEventFromUpload(h.deps, await buildWorkbook([g("G001"), g("G002")], EVENT), "r.xlsx");
    h.advance(16);
    await Promise.all([tick(h.deps), tick(h.deps), tick(h.deps)]);
    expect(h.sentTo("g001@guest.test").filter((m) => m.subject.includes("Reminder"))).toHaveLength(1);
  });

  it("retries a failed send on the next tick", async () => {
    const h = harness();
    h.mailer.failNext = 1;
    await createEventFromUpload(h.deps, await buildWorkbook([g("G001"), g("G002")], EVENT), "r.xlsx");
    expect(h.mailer.sent).toHaveLength(1);
    h.advance(1);
    await tick(h.deps);
    expect(h.mailer.sent.filter((m) => m.subject.includes("invited"))).toHaveLength(2);
  });

  it("matches a reply sent from the base mailbox of a plus-address via the thread", async () => {
    const h = harness();
    const guest = { guest_id: "G001", name: "Tester", email: "me+g001@inbox.test", vip: "No" };
    await createEventFromUpload(h.deps, await buildWorkbook([guest], EVENT), "r.xlsx");
    const invite = h.sentTo("me+g001@inbox.test")[0];
    h.advance(1);
    h.reply("me@inbox.test", "Yes, coming with my wife", invite.messageId);
    await tick(h.deps);
    const g1 = [...h.store.guests.values()][0];
    expect(g1.rsvp).toBe("YES");
    expect(g1.plusOnes).toBe(1);
  });

  it("does not count an unthreaded email from an unknown sender", async () => {
    const h = harness();
    await createEventFromUpload(h.deps, await buildWorkbook([g("G001")], EVENT), "r.xlsx");
    h.advance(1);
    h.reply("stranger@else.test", "Yes, coming with 3 friends");
    await tick(h.deps);
    expect([...h.store.guests.values()][0].replied).toBe(false);
    // Nothing about a non-guest message is kept besides its Message-ID.
    const stored = [...h.store.inbound.values()][0];
    expect(stored).toMatchObject({ fromEmail: "", subject: "", bodyText: "", processed: true });
  });

  it("refuses a second upload of an event that is still running", async () => {
    const h = harness();
    const wb = await buildWorkbook([g("G001")], EVENT);
    expect((await createEventFromUpload(h.deps, wb, "r.xlsx")).ok).toBe(true);
    const second = await createEventFromUpload(h.deps, wb, "r.xlsx");
    expect(second.ok).toBe(false);
    expect(second.errors.join()).toMatch(/already running/);
  });
});
