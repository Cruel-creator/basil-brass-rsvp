"use client";

import {
  Armchair,
  BellRinging,
  CaretRight,
  ChatCircleText,
  Check,
  ClipboardText,
  Clock,
  Copy,
  LockSimple,
  PaperPlaneTilt,
  Question,
  Robot,
  Star,
  UploadSimple,
  WarningOctagon,
} from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState } from "react";
import { SlidingNumber } from "@/components/motion-primitives/sliding-number";
import { StatusChip } from "@/components/StatusChip";
import { cn } from "@/lib/utils";
import type { EventView, SeatParty, TimelineItem } from "@/lib/view";

export const fmtTime = (iso: string | null, withDate = false) =>
  iso
    ? new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata",
        hour: "numeric",
        minute: "2-digit",
        ...(withDate ? { day: "numeric", month: "short" } : { second: "2-digit" }),
        hour12: true,
      }).format(new Date(iso))
    : "—";

/* ------------------------------------------------------------------ seat map */

interface Seat {
  key: string;
  party: SeatParty;
  partyIndex: number;
}

export function SeatMap({ plan, capacity, closed }: { plan: SeatParty[]; capacity: number; closed: boolean }) {
  const [hover, setHover] = useState<string | null>(null);

  const { seated, waitlisted } = useMemo(() => {
    const seated: Seat[] = [];
    const waitlisted: Seat[] = [];
    plan.forEach((p, i) => {
      const target = p.status === "seated" ? seated : waitlisted;
      for (let s = 0; s < p.seats; s++) target.push({ key: `${p.guestCode}-${s}`, party: p, partyIndex: i });
    });
    return { seated, waitlisted };
  }, [plan]);

  const used = seated.length;
  const free = Math.max(0, capacity - used);
  const seatSize = capacity > 80 ? "size-4" : capacity > 40 ? "size-[22px]" : "size-7";

  // Neighbouring parties alternate shade so each party reads as one block.
  const seatClass = (s: Seat) => {
    const alt = s.partyIndex % 2 === 1;
    if (s.party.vip) return alt ? "bg-brass" : "bg-brass-bright";
    return alt ? "bg-[#3f8a64]" : "bg-basil";
  };

  return (
    <section aria-labelledby="seats" className="panel p-5 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div>
          <h2 id="seats" className="card-title">
            {closed ? "Seating" : "Seats if RSVPs closed now"}
          </h2>
          <p className="mt-1 text-[13px] text-ink-subtle">VIPs first, then by reply time. A party always sits together.</p>
        </div>
        <p className="flex items-baseline gap-1.5 text-ink" aria-live="polite">
          <span className="font-display text-[42px] font-[450] leading-none tracking-[-0.03em] tnum">
            <SlidingNumber value={used} />
          </span>
          <span className="text-[15px] text-ink-subtle tnum">of {capacity} seats</span>
        </p>
      </div>

      <div
        className="mt-6 flex flex-wrap gap-1.5"
        role="img"
        aria-label={`${used} of ${capacity} seats taken${waitlisted.length ? `, ${waitlisted.length} seats waitlisted` : ""}`}
      >
        {seated.map((s, i) => (
          <motion.span
            key={s.key}
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", duration: 0.45, bounce: 0, delay: Math.min(i * 0.012, 0.6) }}
            onMouseEnter={() => setHover(s.party.guestCode)}
            onMouseLeave={() => setHover(null)}
            title={`${s.party.firstName}${s.party.vip ? " (VIP)" : ""}`}
            className={cn(
              seatSize,
              "rounded-[6px] shadow-[inset_0_1px_0_rgb(255_255_255/0.22),0_1px_2px_rgb(19_32_26/0.18)] transition-[opacity,box-shadow,translate] duration-200 hover:-translate-y-0.5",
              seatClass(s),
              hover && hover !== s.party.guestCode && "opacity-30",
              hover === s.party.guestCode && "shadow-[0_0_0_2px_var(--color-surface),0_0_0_4px_var(--color-ink)]",
            )}
          />
        ))}
        {Array.from({ length: free }).map((_, i) => (
          <span key={`free-${i}`} className={cn(seatSize, "rounded-[6px] bg-sunken shadow-[inset_0_0_0_1px_var(--color-hairline-strong)]")} />
        ))}
      </div>

      {waitlisted.length > 0 && (
        <div className="mt-4">
          <p className="text-[12.5px] font-medium text-wait">Waitlist, past capacity</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {waitlisted.map((s) => (
              <span
                key={s.key}
                title={`${s.party.firstName} (waitlisted)`}
                onMouseEnter={() => setHover(s.party.guestCode)}
                onMouseLeave={() => setHover(null)}
                className={cn(
                  seatSize,
                  "rounded-[6px] border border-dashed border-wait/60 bg-wait-soft transition-opacity duration-150",
                  hover && hover !== s.party.guestCode && "opacity-30",
                )}
              />
            ))}
          </div>
        </div>
      )}

      {plan.length > 0 ? (
        <ol className="mt-6 flex flex-wrap gap-2" aria-label="Seating order">
          {plan.map((p, i) => (
            <li key={p.guestCode}>
              <button
                type="button"
                onMouseEnter={() => setHover(p.guestCode)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(p.guestCode)}
                onBlur={() => setHover(null)}
                className={cn(
                  "flex h-8 items-center gap-2 rounded-full px-3 text-[12.5px] shadow-[var(--shadow-card)] transition-[box-shadow,translate] duration-200 hover:-translate-y-px",
                  p.status === "waitlisted" ? "bg-wait-soft text-wait" : "bg-surface text-ink",
                  hover === p.guestCode && "shadow-[var(--shadow-card-hover)]",
                )}
              >
                <span className="text-ink-subtle tnum">{i + 1}</span>
                <span className="font-medium">{p.firstName}</span>
                {p.vip && <Star size={12} weight="fill" className="text-brass-bright" aria-label="VIP" />}
                <span className="text-ink-subtle tnum">×{p.seats}</span>
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-6 text-[13.5px] text-ink-subtle">No one has said yes yet. Seats fill in here as replies come in.</p>
      )}

      <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 border-t border-hairline pt-4 text-[12.5px] text-ink-subtle">
        <span className="flex items-center gap-2"><i className="size-3 rounded-[3px] bg-basil" /> Guest party</span>
        <span className="flex items-center gap-2"><i className="size-3 rounded-[3px] bg-brass-bright" /> VIP party</span>
        <span className="flex items-center gap-2"><i className="size-3 rounded-[3px] bg-sunken shadow-[inset_0_0_0_1px_var(--color-hairline)]" /> Free</span>
        <span className="flex items-center gap-2"><i className="size-3 rounded-[3px] border border-dashed border-wait/60 bg-wait-soft" /> Waitlisted</span>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ timeline */

const ICONS = {
  upload: UploadSimple,
  send: PaperPlaneTilt,
  reply: ChatCircleText,
  reminder: BellRinging,
  question: Question,
  bounce: WarningOctagon,
  auto: Robot,
  close: LockSimple,
  report: ClipboardText,
  escalate: Star,
  seat: Armchair,
  clock: Clock,
} as const;

const TONE: Record<TimelineItem["tone"], string> = {
  neutral: "bg-surface text-ink-muted",
  good: "bg-basil-soft text-basil-strong",
  warn: "bg-wait-soft text-wait",
  bad: "bg-danger-soft text-danger",
  brass: "bg-brass-soft text-brass",
};

export function Timeline({ items }: { items: TimelineItem[] }) {
  return (
    <section aria-labelledby="activity" className="panel p-5 sm:p-6">
      <h2 id="activity" className="card-title">
        What happened
      </h2>
      <ol className="relative mt-5 before:absolute before:bottom-4 before:left-[13px] before:top-4 before:w-px before:bg-[linear-gradient(var(--color-basil-tint),var(--color-hairline))]">
        <AnimatePresence initial={false}>
          {items.map((it) => {
            const Icon = ICONS[it.icon];
            return (
              <motion.li
                key={it.id}
                layout="position"
                initial={{ opacity: 0, y: 10, filter: "blur(4px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, y: -6, transition: { duration: 0.15 } }}
                transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                className="relative grid grid-cols-[28px_1fr] gap-3 pb-4 last:pb-0"
              >
                <span
                  className={cn(
                    "relative z-10 grid size-7 place-items-center rounded-md",
                    it.upcoming ? "bg-canvas text-ink-subtle shadow-[inset_0_0_0_1px_var(--color-hairline-strong)]" : cn(TONE[it.tone], "shadow-[var(--shadow-card)]"),
                  )}
                >
                  <Icon size={14} weight={it.upcoming ? "regular" : "bold"} aria-hidden />
                </span>
                <div className="min-w-0 pt-[3px]">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <p className={cn("text-[13.5px] font-medium", it.upcoming ? "text-ink-subtle" : "text-ink")}>{it.title}</p>
                    <time className="text-[12px] text-ink-subtle tnum" dateTime={it.at}>
                      {it.upcoming ? `at ${fmtTime(it.at)}` : fmtTime(it.at)}
                    </time>
                  </div>
                  {it.detail && <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-subtle">{it.detail}</p>}
                </div>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ol>
    </section>
  );
}

/* ------------------------------------------------------------------ final report */

const STATUS_WORDS: Record<string, string> = {
  ATTENDING: "attending",
  WAITLISTED: "waitlisted",
  DECLINED: "declined",
  NO_REPLY: "no reply",
};

export function ReportCard({ report, capacity }: { report: NonNullable<EventView["report"]>; capacity: number }) {
  const [copied, setCopied] = useState(false);
  const counts = report.rows.reduce<Record<string, number>>((m, r) => ({ ...m, [r.status]: (m[r.status] ?? 0) + 1 }), {});

  async function copy() {
    if (!report.email) return;
    try {
      await navigator.clipboard.writeText(report.email.body);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section aria-labelledby="final" className="panel overflow-hidden">
      <div className="relative flex flex-wrap items-end justify-between gap-4 overflow-hidden bg-basil-deep p-5 text-canvas sm:p-6">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(420px_220px_at_100%_0%,rgb(195_154_60/0.2),transparent_70%)]"
          aria-hidden
        />
        <div className="relative">
          <h2 id="final" className="card-title text-canvas">
            Final headcount
          </h2>
          <p className="mt-1.5 flex items-center gap-1.5 text-[13px] text-basil-tint">
            {report.email?.status === "SENT" && <Check size={13} weight="bold" className="text-brass-bright" aria-hidden />}
            {report.email?.status === "SENT" ? `Emailed to the host at ${fmtTime(report.email.sentAt, true)}` : "Being emailed to the host"}
          </p>
        </div>
        <div className="relative text-right">
          <p className="font-display flex justify-end text-[64px] font-[400] leading-[0.9] tracking-[-0.04em] text-canvas tnum">
            <SlidingNumber value={report.total} />
          </p>
          <p className="mt-2 text-[12.5px] text-basil-tint tnum">people incl. plus-ones · {capacity} seats</p>
        </div>
      </div>

      <div className="grid gap-px bg-hairline sm:grid-cols-[1.4fr_1fr]">
        <div className="bg-surface p-5 sm:p-6">
          <table className="w-full text-[13.5px]">
            <caption className="sr-only">One line per guest, as in the host&apos;s email</caption>
            <tbody>
              {report.rows.map((r) => (
                <tr key={r.guestCode} className="border-b border-hairline last:border-0">
                  <td className="py-2 pr-3 font-medium">
                    <span className="inline-flex items-center gap-1.5">
                      {r.name}
                      {r.vip && <Star size={11} weight="fill" className="text-brass-bright" aria-label="VIP" />}
                    </span>
                  </td>
                  <td className="py-2 pr-3"><StatusChip status={r.status} /></td>
                  <td className="py-2 text-right font-medium tnum">{r.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-[12.5px] text-ink-subtle tnum">
            {Object.keys(STATUS_WORDS)
              .filter((s) => counts[s])
              .map((s) => `${counts[s]} ${STATUS_WORDS[s]}`)
              .join(" · ")}
          </p>
        </div>
        <div className="bg-surface p-5 sm:p-6">
          <h3 className="text-[13px] font-semibold text-ink">Dietary requirements</h3>
          {report.dietary.length ? (
            <ul className="mt-3 space-y-2">
              {report.dietary.map((d) => (
                <li key={d.label} className="flex items-center justify-between gap-3 text-[13.5px]">
                  <span>{d.label}</span>
                  <span className="grid h-6 min-w-6 place-items-center rounded-sm bg-basil-soft px-1.5 text-[12.5px] font-semibold text-basil-strong tnum">
                    {d.count}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-[13.5px] text-ink-subtle">None reported.</p>
          )}
          {report.notes.length > 0 && (
            <>
              <h3 className="mt-5 text-[13px] font-semibold text-ink">Notes for the host</h3>
              <ul className="mt-2 space-y-1.5 text-[12.5px] leading-relaxed text-ink-muted">
                {report.notes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>

      {report.email && (
        <details className="group border-t border-hairline">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-3.5 text-[13px] font-medium text-ink-muted hover:text-ink sm:px-6">
            <span>Exact email text · {report.email.subject}</span>
            <CaretRight size={14} weight="bold" className="text-ink-subtle transition-[rotate] duration-200 group-open:rotate-90" aria-hidden />
          </summary>
          <div className="relative bg-canvas px-5 pb-5 pt-1 sm:px-6">
            <button type="button" onClick={copy} className="btn btn-quiet absolute right-5 top-2 min-h-8 px-2.5 text-[12.5px] sm:right-6">
              {copied ? <Check size={14} weight="bold" aria-hidden /> : <Copy size={14} aria-hidden />} {copied ? "Copied" : "Copy"}
            </button>
            <pre className="overflow-x-auto whitespace-pre font-mono text-[12.5px] leading-relaxed text-ink">{report.email.body}</pre>
          </div>
        </details>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ guest table */

/** "Priya Kulkarni" -> "PK" */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

/** "Nut allergy, Nut allergy, Vegan" -> "Nut allergy ×2, Vegan" */
function dietarySummary(items: string[]): string {
  if (!items.length) return "—";
  const counts = new Map<string, number>();
  for (const d of items) counts.set(d, (counts.get(d) ?? 0) + 1);
  return [...counts].map(([d, n]) => (n > 1 ? `${d} ×${n}` : d)).join(", ");
}

export function GuestTable({ guests, closed }: { guests: EventView["guests"]; closed: boolean }) {
  return (
    <section aria-labelledby="guests" className="panel overflow-hidden">
      <div className="flex items-baseline justify-between p-5 pb-3 sm:px-6">
        <h2 id="guests" className="card-title">
          Guests
        </h2>
        <span className="text-[13px] text-ink-subtle tnum">
          {guests.filter((g) => g.replied).length} of {guests.length} replied
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-[13.5px]">
          <thead className="text-[12px] text-ink-subtle">
            <tr className="border-y border-hairline bg-canvas">
              <th className="px-5 py-2.5 font-medium sm:pl-6">Guest</th>
              <th className="px-3 py-2.5 font-medium">RSVP</th>
              <th className="px-3 py-2.5 text-right font-medium">Party</th>
              <th className="px-3 py-2.5 font-medium">Dietary</th>
              <th className="px-3 py-2.5 font-medium">Follow-ups</th>
              {closed && <th className="px-5 py-2.5 font-medium sm:pr-6">Final</th>}
            </tr>
          </thead>
          <tbody>
            {guests.map((g) => (
              <tr key={g.guestCode} className="border-b border-hairline transition-[background-color] duration-200 last:border-0 hover:bg-basil-soft/35">
                <td className="px-5 py-3 sm:pl-6">
                  <div className="flex items-center gap-3">
                    <span
                      className={cn(
                        "grid size-9 shrink-0 place-items-center rounded-full text-[12.5px] font-semibold tracking-[0.01em]",
                        g.vip ? "bg-brass-soft text-brass shadow-[inset_0_0_0_1.5px_var(--color-brass-bright)]" : "bg-basil-soft text-basil-strong",
                      )}
                      aria-hidden
                    >
                      {initials(g.name)}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-ink">{g.name}</span>
                        {g.vip && (
                          <span className="inline-flex h-5 items-center gap-1 rounded-full bg-brass-soft px-2 text-[11px] font-semibold text-brass">
                            <Star size={10} weight="fill" aria-hidden /> VIP
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[12px] text-ink-subtle">{g.email}</div>
                    </div>
                  </div>
                </td>
                <td className="px-3 py-3">
                  <StatusChip status={closed && g.rsvp === "PENDING" ? "NO_REPLY" : g.rsvp} />
                  {(g.optedOut || g.unreachable) && (
                    <div className="mt-1 text-[11.5px] text-ink-subtle">{g.unreachable ? "Email bounced" : "Asked not to be emailed"}</div>
                  )}
                </td>
                <td className="px-3 py-3 text-right font-medium tnum">{g.rsvp === "YES" ? 1 + g.plusOnes : "—"}</td>
                <td className="max-w-[240px] px-3 py-3 text-ink-muted">{dietarySummary(g.dietary)}</td>
                <td className="px-3 py-3 text-[12.5px] text-ink-muted tnum">
                  {g.remindersSent}/2 reminders{g.clarifySent ? " · 1 question" : ""}
                </td>
                {closed && (
                  <td className="px-5 py-3 sm:pr-6">
                    {g.finalStatus ? (
                      <span className="inline-flex items-center gap-2">
                        <StatusChip status={g.finalStatus} />
                        <span className="font-medium tnum">{g.finalCount}</span>
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
