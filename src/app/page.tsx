import { configStatus } from "@/lib/deps";
import { getDeps } from "@/lib/deps";
import { fmtIst } from "@/lib/templates";
import UploadForm from "./UploadForm";

export const dynamic = "force-dynamic";

async function recentEvents() {
  try {
    const deps = await getDeps();
    return await deps.store.listEvents(10);
  } catch {
    return [];
  }
}

export default async function Home() {
  const cfg = configStatus();
  const events = cfg.database ? await recentEvents() : [];

  return (
    <>
      <h1>Get the headcount right</h1>
      <p className="lead">
        Upload the guest list for one event. We email every guest, chase the ones who don&apos;t reply, read their answers,
        respect the venue capacity (VIPs first) and email the host one <b>Final headcount</b> with a dietary summary when RSVPs
        close. The caterer is never contacted.
      </p>

      {(!cfg.database || !cfg.smtp || !cfg.imap) && (
        <div className="alert err">
          The server is not fully configured, so uploads can&apos;t start yet. Missing: {cfg.missing.join(", ")}.
        </div>
      )}

      <div className="grid2">
        <div className="card">
          <h2>1. Upload the guest list</h2>
          <UploadForm />
        </div>
        <div className="card">
          <h2>How it works</h2>
          <ol className="steps">
            <li>
              Use the template: a <code>Guests</code> sheet and an <code>Event</code> sheet.{" "}
              <a href="/api/template">Download template</a>
            </li>
            <li>We check the file first. If anything is wrong, nothing goes to guests and you see exactly what to fix.</li>
            <li>Every guest gets one invitation, up to 2 reminders, and at most 1 clarifying question.</li>
            <li>When the window closes, the host gets the Final headcount, plus an ESCALATION email for any VIP who never replied.</li>
          </ol>
          <p className="small" style={{ marginTop: 12 }}>
            Reply reading: {cfg.llm ? "AI parser with keyword fallback" : "keyword rules (no AI key set)"}.
          </p>
        </div>
      </div>

      {events.length > 0 && (
        <div className="card">
          <h2>Recent events</h2>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Name</th>
                  <th>Status</th>
                  <th>RSVPs close</th>
                </tr>
              </thead>
              <tbody>
                {events.map((e) => (
                  <tr key={e.id}>
                    <td>
                      <a href={`/events/${e.id}`}>{e.eventCode}</a>
                    </td>
                    <td>{e.name}</td>
                    <td>
                      <span className={`pill ${e.status}`}>{e.status}</span>
                    </td>
                    <td>{fmtIst(e.closesAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
