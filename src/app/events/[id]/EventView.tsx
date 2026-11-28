"use client";

import { useCallback, useEffect, useState } from "react";
import type { EventView as View } from "@/lib/view";

type Data = (View & { ok: true }) | { ok: false; error: string };

const fmt = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata",
        hour: "numeric",
        minute: "2-digit",
        second: "2-digit",
        day: "numeric",
        month: "short",
        hour12: true,
      }).format(new Date(iso))
    : "—";

function countdown(to: string | null, now: number) {
  if (!to) return "starts when the first invite is sent";
  const ms = Date.parse(to) - now;
  if (ms <= 0) return "closing…";
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return `${m}m ${String(s).padStart(2, "0")}s left`;
}

export default function EventView({ id }: { id: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [now, setNow] = useState(Date.now());
  const [ticking, setTicking] = useState(false);
  const [lastTick, setLastTick] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/events/${id}`, { cache: "no-store" });
      setData(await r.json());
    } catch {
      setData({ ok: false, error: "Could not reach the server." });
    }
  }, [id]);

  const runTick = useCallback(async () => {
    setTicking(true);
    try {
      const r = await fetch("/api/tick", { method: "POST" });
      const j = await r.json().catch(() => null);
      setLastTick(j?.ok ? `Checked inbox & sent ${j.events?.reduce((s: number, e: { sent: number }) => s + e.sent, 0) ?? 0} email(s)` : j?.error ?? "Tick failed");
    } catch {
      setLastTick("Tick failed (network)");
    } finally {
      setTicking(false);
      load();
    }
  }, [load]);

  useEffect(() => {
    load();
    const poll = setInterval(load, 10_000);
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(clock);
    };
  }, [load]);

  // While the page is open and the event is running, nudge the engine every 30s
  // (the external cron is the primary driver; this is a backup).
  const running = data?.ok && data.event.status === "RUNNING";
  useEffect(() => {
    if (!running) return;
    const t = setInterval(runTick, 30_000);
    return () => clearInterval(t);
  }, [running, runTick]);

  if (!data) return <p className="small">Loading…</p>;
  if (!data.ok)
    return (
      <div className="alert err">
        {data.error} <a href="/">Back to upload</a>
      </div>
    );

  const { event: e, stats, guests, outbox, inbound, finalReport } = data;
  const pct = Math.min(100, Math.round((stats.yesSeats / Math.max(1, e.capacity)) * 100));

  return (
    <>
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 6 }}>
        <h1>
          [{e.eventCode}] {e.name}
        </h1>
        <span className={`pill ${e.status}`}>{e.status}</span>
      </div>
      <p className="lead">
        Host {e.hostEmail} · reminders every {e.gapMin} min (max 2) · window {e.windowMin} min ·{" "}
        {e.status === "RUNNING" ? (
          <b>RSVPs close {fmt(e.closesAt)} ({countdown(e.closesAt, now)})</b>
        ) : (
          <b>Closed {fmt(e.closedAt)}</b>
        )}
      </p>

      {e.warnings.length > 0 && (
        <div className="alert warn">
          <ul>
            {e.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="stats">
        <div className="stat">
          <span>{e.status === "CLOSED" ? "Final headcount" : "Seats requested"}</span>
          <b>
            {stats.yesSeats} / {e.capacity}
          </b>
          <div className="bar">
            <i style={{ width: `${pct}%` }} />
          </div>
        </div>
        <div className="stat">
          <span>Guests replied</span>
          <b>
            {stats.replied} / {stats.guests}
          </b>
        </div>
        <div className="stat">
          <span>Emails sent</span>
          <b>{stats.emailsSent}</b>
        </div>
        <div className="stat">
          <span>Emails queued</span>
          <b>{stats.emailsPending}</b>
        </div>
      </div>

      <div className="row" style={{ marginBottom: 18 }}>
        <button className="btn ghost" onClick={runTick} disabled={ticking}>
          {ticking ? "Checking…" : "Check inbox & send now"}
        </button>
        {lastTick && <span className="small">{lastTick}</span>}
      </div>

      {finalReport && (
        <div className="card">
          <h2>
            {finalReport.subject}{" "}
            <span className={`pill ${finalReport.status}`}>{finalReport.status === "SENT" ? `emailed ${fmt(finalReport.sentAt)}` : finalReport.status}</span>
          </h2>
          <pre className="report">{finalReport.body}</pre>
          <p className="small" style={{ marginTop: 10 }}>
            {e.sheetSyncedAt
              ? `Copied to the Google Sheet at ${fmt(e.sheetSyncedAt)}.`
              : e.sheetError
                ? `Google Sheet not updated yet (retrying every minute): ${e.sheetError}`
                : "Google Sheet export is not set up."}
          </p>
        </div>
      )}

      <div className="card">
        <h2>Guests</h2>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Name</th>
                <th>RSVP</th>
                <th>Party</th>
                <th>Dietary</th>
                <th>Reminders</th>
                <th>Final</th>
              </tr>
            </thead>
            <tbody>
              {guests.map((g) => (
                <tr key={g.guestCode}>
                  <td>
                    {g.guestCode} {g.vip && <span className="pill vip">VIP</span>}
                  </td>
                  <td>
                    {g.name}
                    <div className="small">{g.email}</div>
                  </td>
                  <td>
                    <span className={`pill ${g.rsvp}`}>{g.rsvp}</span>
                    {g.optedOut && <div className="small">opted out</div>}
                    {g.unreachable && <div className="small">email bounced</div>}
                  </td>
                  <td>{g.rsvp === "YES" ? 1 + g.plusOnes : "—"}</td>
                  <td>{g.dietary.join(", ") || "—"}</td>
                  <td>
                    {g.remindersSent}
                    {g.clarifySent && <div className="small">+ clarifying</div>}
                  </td>
                  <td>{g.finalStatus ? <span className={`pill ${g.finalStatus}`}>{`${g.finalStatus} | ${g.finalCount}`}</span> : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid2">
        <div className="card">
          <h2>Replies received</h2>
          {inbound.length === 0 ? (
            <p className="small">No replies yet.</p>
          ) : (
            <div className="scroll">
              <table>
                <tbody>
                  {inbound.map((i, k) => (
                    <tr key={k}>
                      <td style={{ whiteSpace: "nowrap" }}>{fmt(i.receivedAt)}</td>
                      <td>
                        <b>{i.from}</b> {i.intent && <span className="pill">{i.intent}</span>}
                        <div className="small">{i.note}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="card">
          <h2>Email log</h2>
          <div className="scroll" style={{ maxHeight: 420, overflowY: "auto" }}>
            <table>
              <tbody>
                {outbox.map((o, k) => (
                  <tr key={k}>
                    <td style={{ whiteSpace: "nowrap" }}>{fmt(o.sentAt)}</td>
                    <td>
                      <b>{o.to}</b> · {o.subject}
                      {o.error && <div className="small">{o.error}</div>}
                    </td>
                    <td>
                      <span className={`pill ${o.status}`}>{o.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
