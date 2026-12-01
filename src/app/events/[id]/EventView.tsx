"use client";

import { ArrowLeft, ArrowsClockwise, WarningCircle } from "@phosphor-icons/react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { TextShimmer } from "@/components/motion-primitives/text-shimmer";
import { StatusChip } from "@/components/StatusChip";
import type { EventView as View } from "@/lib/view";
import { GuestTable, ReportCard, SeatMap, Timeline, fmtTime } from "./parts";

type Data = (View & { ok: true }) | { ok: false; error: string };

function Countdown({ to }: { to: string | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!to) return <span>starts with the first invitation</span>;
  const ms = Date.parse(to) - now;
  if (ms <= 0) return <span className="font-medium text-ink">closing now</span>;
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return (
    <span className="font-medium text-ink tnum">
      {m}:{String(s).padStart(2, "0")} left
    </span>
  );
}

function Skeleton() {
  const bar = "rounded-md bg-hairline animate-skeleton";
  return (
    <div aria-busy="true" aria-label="Loading event">
      <div className={`${bar} h-4 w-24`} />
      <div className={`${bar} mt-5 h-10 w-80 max-w-full`} />
      <div className={`${bar} mt-3 h-4 w-[28rem] max-w-full`} />
      <div className="mt-10 grid gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="panel h-72 p-6">
          <div className={`${bar} h-4 w-40`} />
          <div className="mt-8 flex flex-wrap gap-1">
            {Array.from({ length: 24 }).map((_, i) => (
              <span key={i} className="size-[22px] rounded-[5px] bg-sunken" />
            ))}
          </div>
        </div>
        <div className="panel h-72 p-6">
          <div className={`${bar} h-4 w-32`} />
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={`${bar} mt-6 h-3.5 w-full`} />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function EventView({ id }: { id: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [ticking, setTicking] = useState(false);
  const [lastTick, setLastTick] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/events/${id}`, { cache: "no-store" });
      setData(await r.json());
    } catch {
      setData((d) => (d && d.ok ? d : { ok: false, error: "Couldn't reach the server. Retrying…" }));
    }
  }, [id]);

  const runTick = useCallback(async () => {
    setTicking(true);
    try {
      const r = await fetch("/api/tick", { method: "POST" });
      const j = await r.json().catch(() => null);
      const sent = j?.events?.reduce((s: number, e: { sent: number }) => s + (e.sent ?? 0), 0) ?? 0;
      setLastTick(j?.ok ? `Checked ${fmtTime(new Date().toISOString())} · ${j.ingested ?? 0} new repl${j.ingested === 1 ? "y" : "ies"}, ${sent} sent` : j?.error ?? "Check failed");
    } catch {
      setLastTick("Check failed (network)");
    } finally {
      setTicking(false);
      load();
    }
  }, [load]);

  useEffect(() => {
    load();
    const poll = setInterval(load, 10_000);
    return () => clearInterval(poll);
  }, [load]);

  // The external cron drives the engine every minute; an open page nudges it too.
  const running = data?.ok && data.event.status === "RUNNING";
  useEffect(() => {
    if (!running) return;
    const t = setInterval(runTick, 30_000);
    return () => clearInterval(t);
  }, [running, runTick]);

  // Title the tab with the event name once it is known.
  const title = data && data.ok ? data.event.name : null;
  useEffect(() => {
    if (title) document.title = `${title} RSVPs · Basil & Brass`;
  }, [title]);

  if (!data) return <Skeleton />;
  if (!data.ok)
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <WarningCircle size={32} className="mx-auto text-ink-subtle" aria-hidden />
        <h1 className="mt-4 text-[22px] font-semibold tracking-[-0.02em]">We couldn&apos;t open this event</h1>
        <p className="mt-2 text-[14px] text-ink-muted">{data.error}</p>
        <Link href="/" className="btn btn-quiet mt-6">
          <ArrowLeft size={14} aria-hidden /> Back to upload
        </Link>
      </div>
    );

  const { event: e, stats, seatPlan, timeline, guests, report } = data;
  const closed = e.status === "CLOSED";

  return (
    <div>
      <Link href="/" className="inline-flex items-center gap-1.5 rounded-md text-[13px] font-medium text-ink-subtle no-underline hover:text-ink">
        <ArrowLeft size={14} aria-hidden /> All events
      </Link>

      <header className="mt-5 flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <StatusChip status={e.status} />
          </div>
          <h1 className="font-display mt-4 text-[36px] font-[450] leading-[1.04] tracking-[-0.025em] sm:text-[52px]">{e.name}</h1>
          <p className="mt-4 flex flex-wrap gap-x-2 gap-y-1 text-[13.5px] text-ink-subtle">
            <span>Host {e.hostEmail}</span>
            <span aria-hidden>·</span>
            <span className="tnum"><b className="font-semibold text-ink">{stats.replied}</b> of {stats.guests} replied</span>
            <span aria-hidden>·</span>
            <span className="tnum"><b className="font-semibold text-ink">{stats.emailsSent}</b> emails sent</span>
            <span aria-hidden>·</span>
            {closed ? (
              <span>Closed {fmtTime(e.closedAt, true)}</span>
            ) : (
              <span>
                RSVPs close {e.closesAt ? fmtTime(e.closesAt, true) : "soon"} · <Countdown to={e.closesAt} />
              </span>
            )}
          </p>
        </div>

        {!closed && (
          <div className="flex flex-col items-start gap-1.5 sm:items-end">
            <button type="button" className="btn btn-quiet" onClick={runTick} disabled={ticking}>
              <ArrowsClockwise size={15} className={ticking ? "animate-spin" : ""} aria-hidden />
              {ticking ? <TextShimmer duration={1.2}>Checking inbox…</TextShimmer> : "Check inbox now"}
            </button>
            <span className="text-[12px] text-ink-subtle tnum" aria-live="polite">
              {lastTick ?? `Reminders every ${e.gapMin} min, at most 2`}
            </span>
          </div>
        )}
      </header>

      {e.warnings.length > 0 && (
        <ul className="mt-6 space-y-1 rounded-lg bg-wait-soft px-4 py-3 text-[13.5px] text-wait">
          {e.warnings.map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ul>
      )}

      <div className="mt-9 grid items-start gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="stagger grid gap-6">
          {report && <ReportCard report={report} capacity={e.capacity} />}
          <SeatMap plan={seatPlan} capacity={e.capacity} closed={closed} />
        </div>
        <div className="animate-rise [animation-delay:120ms] lg:sticky lg:top-20">
          <Timeline items={timeline} />
        </div>
      </div>

      <div className="mt-6 animate-rise [animation-delay:240ms]">
        <GuestTable guests={guests} closed={closed} />
      </div>
    </div>
  );
}
