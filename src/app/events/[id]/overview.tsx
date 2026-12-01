"use client";

import { BellRinging, Check, Copy, DownloadSimple, EnvelopeSimple, Question } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import type { EventView } from "@/lib/view";
import { bucketOf, fmtTime } from "./parts";

/* ------------------------------------------------------------------ RSVP bar */

const SEGMENTS = [
  { key: "attending", closed: "Attending", open: "Coming", bar: "bg-basil", chip: "bg-basil-soft text-basil-strong", dot: "bg-basil" },
  { key: "waitlisted", closed: "Waitlisted", open: "Over capacity", bar: "bg-[#d7a73a]", chip: "bg-wait-soft text-wait", dot: "bg-[#c08a1e]" },
  { key: "declined", closed: "Declined", open: "Not coming", bar: "bg-danger", chip: "bg-danger-soft text-danger", dot: "bg-danger" },
  { key: "noreply", closed: "No reply", open: "Waiting", bar: "bg-hairline-strong", chip: "bg-sunken text-ink-muted", dot: "bg-ink-subtle/60" },
] as const;

/** One line for the whole event: every guest in one segment, sized by how many guests are in it. */
export function RsvpBar({ data }: { data: EventView }) {
  const closed = data.event.status === "CLOSED";
  const waitlisted = new Set(data.seatPlan.filter((p) => p.status === "waitlisted").map((p) => p.guestCode));
  const counts = { attending: 0, waitlisted: 0, declined: 0, noreply: 0 };
  for (const g of data.guests) counts[bucketOf(g, closed, waitlisted)]++;
  const seats: Partial<Record<keyof typeof counts, number>> = { attending: data.stats.seated, waitlisted: data.stats.waitlistedSeats };
  const total = data.guests.length || 1;

  return (
    <section aria-labelledby="replies" className="panel p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="replies" className="card-title">
          Replies
        </h2>
        <p className="text-[13px] text-ink-subtle tnum">
          <b className="font-semibold text-ink">{data.stats.replied}</b> of {data.stats.guests} replied · {data.stats.emailsSent} emails sent
        </p>
      </div>

      <div
        className="mt-5 flex h-3.5 gap-[3px] overflow-hidden rounded-full"
        role="img"
        aria-label={SEGMENTS.map((s) => `${counts[s.key]} ${closed ? s.closed : s.open}`).join(", ")}
      >
        {SEGMENTS.filter((s) => counts[s.key] > 0).map((s) => (
          <span key={s.key} className={cn("block h-full", s.bar)} style={{ flexGrow: counts[s.key] / total, flexBasis: 0 }} />
        ))}
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-4">
        {SEGMENTS.map((s) => (
          <div key={s.key} className={cn(counts[s.key] === 0 && "opacity-55")}>
            <dt className="sr-only">{closed ? s.closed : s.open}</dt>
            <dd className="font-display text-[36px] font-[400] leading-none tracking-[-0.03em] text-ink tnum">{counts[s.key]}</dd>
            <dd className="mt-2.5 flex flex-wrap items-center gap-2">
              <span className={cn("inline-flex h-6 items-center gap-1.5 rounded-full pl-2 pr-2.5 text-[12px] font-medium", s.chip)}>
                <i className={cn("block size-1.5 rounded-full", s.dot)} aria-hidden />
                {closed ? s.closed : s.open}
              </span>
              {seats[s.key] ? <span className="text-[12px] text-ink-subtle tnum">{seats[s.key]} seats</span> : null}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/* ------------------------------------------------------------------ live band */

function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

const hm = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso));

const list = (names: string[]) =>
  names.length <= 2 ? names.join(" and ") : `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;

/** While RSVPs are open: how long is left, how many replied, and what the system does next. */
export function LiveBand({ data }: { data: EventView }) {
  const now = useNow();
  const { event: e, stats, live } = data;
  if (e.status === "CLOSED" || !live) return null;

  const left = e.closesAt ? Date.parse(e.closesAt) - now : null;
  const clock =
    left === null ? "—" : left <= 0 ? "0:00" : `${Math.floor(left / 60000)}:${String(Math.floor((left % 60000) / 1000)).padStart(2, "0")}`;

  return (
    <section
      aria-label="RSVPs in progress"
      className="relative isolate overflow-hidden rounded-[20px] bg-basil-deep px-6 py-6 text-canvas shadow-[var(--shadow-lift)] sm:px-8 sm:py-7"
    >
      <div
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(560px_280px_at_100%_0%,rgb(195_154_60/0.22),transparent_70%),radial-gradient(420px_240px_at_0%_100%,rgb(63_138_100/0.3),transparent_70%)]"
        aria-hidden
      />
      <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr_1fr_1fr] lg:items-end">
        <div>
          <p className="flex items-center gap-2 text-[12px] font-medium uppercase tracking-[0.06em] text-brass-bright">
            <i className="block size-1.5 animate-pulse-soft rounded-full bg-[#7fd1a4]" aria-hidden /> Time left
          </p>
          <p className="font-display mt-2 text-[64px] font-[400] leading-[0.95] tracking-[-0.03em] tnum sm:text-[76px]">
            {e.closesAt ? clock : "Soon"}
          </p>
          <p className="mt-1.5 text-[13px] text-basil-tint">
            {e.closesAt ? `until RSVPs close at ${hm(e.closesAt)}` : "The clock starts with the first invitation."}
          </p>
        </div>

        <div className="border-t border-basil-deep-line pt-4">
          <p className="font-display text-[34px] leading-none tnum">
            {stats.replied} <span className="text-[18px] text-basil-tint">of {stats.guests}</span>
          </p>
          <p className="mt-2 text-[13px] text-basil-tint">replied so far</p>
        </div>

        <div className="border-t border-basil-deep-line pt-4">
          <p className="flex items-center gap-2 text-[12px] font-medium uppercase tracking-[0.06em] text-brass-bright">
            <BellRinging size={13} weight="bold" aria-hidden /> Next reminder
          </p>
          {live.nextReminder ? (
            <>
              <p className="font-display mt-2 text-[22px] leading-tight">{list(live.nextReminder.names)}</p>
              <p className="mt-1 text-[13px] text-basil-tint tnum">
                reminder {live.nextReminder.seq} of 2 at {hm(live.nextReminder.at)}
              </p>
            </>
          ) : (
            <p className="mt-2 text-[14px] text-basil-tint">{live.waiting ? "No more reminders before RSVPs close." : "Everyone has replied."}</p>
          )}
        </div>

        <div className="border-t border-basil-deep-line pt-4">
          <p className="flex items-center gap-2 text-[12px] font-medium uppercase tracking-[0.06em] text-brass-bright">
            <Question size={13} weight="bold" aria-hidden /> Clarifying
          </p>
          {live.clarifying.length ? (
            <>
              <p className="font-display mt-2 text-[22px] leading-tight">{list(live.clarifying)}</p>
              <p className="mt-1 text-[13px] text-basil-tint">sent the one clarifying question</p>
            </>
          ) : (
            <p className="mt-2 text-[14px] text-basil-tint">No unclear replies so far.</p>
          )}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ host email */

const PREVIEW_LINES = 14;

/** The Final headcount as it landed in the host's inbox, with copy and download. */
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The email itself keeps guest IDs (the case's required "G001 | ATTENDING | 2" format);
 * on screen we can read it with names in their place.
 */
function withNames(body: string, names: [string, string][]): string {
  return names.reduce((text, [code, name]) => text.replace(new RegExp(`(^|[^\\w-])${escapeRe(code)}(?![\\w-])`, "gm"), `$1${name}`), body);
}

export function HostEmail({ email, names }: { email: NonNullable<NonNullable<EventView["report"]>["email"]>; names: [string, string][] }) {
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState(false);
  const [asSent, setAsSent] = useState(false);
  const text = asSent ? email.body : withNames(email.body, names);
  const lines = text.split("\n");
  const long = lines.length > PREVIEW_LINES + 2;
  const body = long && !open ? lines.slice(0, PREVIEW_LINES).join("\n") : text;

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${email.subject.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "final-headcount"}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section aria-labelledby="host-email" className="panel overflow-hidden">
      <div className="flex items-start gap-3 border-b border-hairline px-5 py-4 sm:px-6">
        <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-basil text-canvas shadow-[var(--shadow-card)]" aria-hidden>
          <EnvelopeSimple size={16} weight="bold" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <h2 id="host-email" className="truncate text-[15px] font-semibold text-ink">
              {email.subject}
            </h2>
            <span className="text-[12.5px] text-ink-subtle tnum">{email.sentAt ? fmtTime(email.sentAt, true) : "Sending…"}</span>
          </div>
          <p className="mt-0.5 text-[12.5px] text-ink-subtle">
            From <span className="font-medium text-ink">Basil &amp; Brass RSVPs</span> · to the host
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4 sm:px-6">
        <div role="radiogroup" aria-label="Show guests as" className="inline-flex rounded-full bg-sunken p-0.5 text-[12.5px]">
          {[
            { v: false, label: "Guest names" },
            { v: true, label: "As emailed (IDs)" },
          ].map((o) => (
            <button
              key={o.label}
              type="button"
              role="radio"
              aria-checked={asSent === o.v}
              onClick={() => setAsSent(o.v)}
              className={cn(
                "h-7 rounded-full px-3 font-medium transition-[background-color,color,box-shadow] duration-200",
                asSent === o.v ? "bg-surface text-ink shadow-[var(--shadow-card)]" : "text-ink-muted hover:text-ink",
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
        {!asSent && <span className="text-[12px] text-ink-subtle">The host&apos;s email lists guest IDs.</span>}
      </div>
      <div className="relative">
        <pre className="overflow-x-auto whitespace-pre px-5 pb-4 pt-3 font-mono text-[12.5px] leading-[1.7] text-ink sm:px-6">{body}</pre>
        {long && !open && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-[linear-gradient(transparent,var(--color-surface))]" aria-hidden />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 px-5 pb-5 sm:px-6">
        <button type="button" onClick={copy} className="btn btn-primary min-h-9 px-3.5 text-[13px]">
          {copied ? <Check size={14} weight="bold" aria-hidden /> : <Copy size={14} aria-hidden />}
          {copied ? "Copied" : "Copy text"}
        </button>
        <button type="button" onClick={download} className="btn btn-quiet min-h-9 px-3.5 text-[13px]">
          <DownloadSimple size={14} aria-hidden /> Download .txt
        </button>
        {long && (
          <button type="button" onClick={() => setOpen((o) => !o)} className="btn min-h-9 px-3 text-[13px] text-basil hover:text-basil-strong">
            {open ? "Show less" : `Show all ${lines.length} lines`}
          </button>
        )}
      </div>
    </section>
  );
}
