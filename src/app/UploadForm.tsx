"use client";

import { useRef, useState } from "react";

interface Result {
  ok: boolean;
  eventId?: string;
  errors?: string[];
  warnings?: string[];
  hostNotified?: boolean;
}

export default function UploadForm() {
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function submit() {
    if (!file) return;
    setBusy(true);
    setRes(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await fetch("/api/events", { method: "POST", body: fd });
      let data: Result;
      try {
        data = await r.json();
      } catch {
        data = { ok: false, errors: [`The server returned an unexpected response (HTTP ${r.status}).`] };
      }
      setRes(data);
      if (data.ok && data.eventId) {
        setTimeout(() => (window.location.href = `/events/${data.eventId}`), 1200);
      }
    } catch {
      setRes({ ok: false, errors: ["Could not reach the server. Check your connection and try again."] });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <label
        className={`drop${over ? " over" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) setFile(f);
        }}
      >
        <input
          ref={input}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
        {file ? (
          <>
            <b>{file.name}</b>
            <div className="small">{(file.size / 1024).toFixed(1)} KB — click to choose another file</div>
          </>
        ) : (
          <>
            <b>Drop the .xlsx guest list here</b>
            <div className="small">or click to choose a file</div>
          </>
        )}
      </label>

      <div className="row" style={{ marginTop: 14 }}>
        <button className="btn" disabled={!file || busy} onClick={submit}>
          {busy ? "Checking & sending invites…" : "Validate & start RSVPs"}
        </button>
      </div>

      {res && !res.ok && (
        <div className="alert err" role="alert">
          <b>Not started — no emails were sent to guests.</b>
          <ul>
            {(res.errors ?? ["Unknown error"]).map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
          {res.hostNotified && <div style={{ marginTop: 6 }}>The host has also been emailed this list.</div>}
        </div>
      )}
      {res && res.warnings && res.warnings.length > 0 && (
        <div className="alert warn">
          <b>Heads-up</b>
          <ul>
            {res.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}
      {res && res.ok && <div className="alert ok">Started. Invitations are going out — opening the event page…</div>}
    </div>
  );
}
