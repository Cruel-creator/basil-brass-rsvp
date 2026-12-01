"use client";

import { CheckCircle, FileXls, UploadSimple, WarningCircle, X } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { useRef, useState } from "react";
import { TextShimmer } from "@/components/motion-primitives/text-shimmer";
import { cn } from "@/lib/utils";

interface Result {
  ok: boolean;
  eventId?: string;
  errors?: string[];
  warnings?: string[];
  hostNotified?: boolean;
}

const MAX_BYTES = 2 * 1024 * 1024;

function localCheck(f: File): string | null {
  if (!/\.xlsx$/i.test(f.name)) return `“${f.name}” isn't an .xlsx file. Upload the Excel template.`;
  if (f.size === 0) return "That file is empty.";
  if (f.size > MAX_BYTES) return "That file is larger than 2 MB.";
  return null;
}

const reveal = {
  initial: { opacity: 0, y: 8, filter: "blur(4px)" },
  animate: { opacity: 1, y: 0, filter: "blur(0px)" },
  exit: { opacity: 0, y: -6, filter: "blur(4px)", transition: { duration: 0.15, ease: "easeIn" as const } },
  transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] as const },
};

export default function UploadForm() {
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const input = useRef<HTMLInputElement>(null);

  function choose(f: File | null) {
    setRes(null);
    if (!f) return setFile(null);
    const err = localCheck(f);
    if (err) {
      setFile(null);
      setRes({ ok: false, errors: [err] });
      return;
    }
    setFile(f);
  }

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
        data = { ok: false, errors: [`The server sent an unexpected response (HTTP ${r.status}). Try again in a moment.`] };
      }
      setRes(data);
      if (data.ok && data.eventId) setTimeout(() => (window.location.href = `/events/${data.eventId}`), 900);
    } catch {
      setRes({ ok: false, errors: ["Couldn't reach the server. Check your connection and try again."] });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel p-2">
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          choose(e.dataTransfer.files?.[0] ?? null);
        }}
        className={cn(
          "group relative flex min-h-[168px] cursor-pointer flex-col items-center justify-center gap-3 rounded-lg border border-dashed px-6 py-8 text-center",
          "transition-[background-color,border-color] duration-200 ease-[var(--ease-ui)]",
          "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-basil",
          "min-h-[196px] transition-[background-color,border-color,box-shadow] duration-300",
          over
            ? "border-basil bg-basil-soft shadow-[inset_0_0_0_3px_rgb(44_106_77/0.12)]"
            : "border-basil/30 bg-[linear-gradient(180deg,var(--color-canvas),rgb(228_239_232/0.55))] hover:border-basil/60 hover:bg-basil-soft/50",
        )}
      >
        <input
          ref={input}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          onChange={(e) => choose(e.target.files?.[0] ?? null)}
        />
        <AnimatePresence mode="wait" initial={false}>
          {file ? (
            <motion.div key="file" {...reveal} className="flex items-center gap-3 text-left">
              <span className="grid size-12 place-items-center rounded-xl bg-surface text-basil shadow-[var(--shadow-card)]">
                <FileXls size={24} weight="duotone" aria-hidden />
              </span>
              <span>
                <span className="block max-w-[32ch] truncate text-[15px] font-medium text-ink">{file.name}</span>
                <span className="block text-[13px] text-ink-subtle tnum">
                  {(file.size / 1024).toFixed(1)} KB · click or drop to replace
                </span>
              </span>
            </motion.div>
          ) : (
            <motion.div key="empty" {...reveal} className="flex flex-col items-center gap-3">
              <span className="grid size-12 place-items-center rounded-xl bg-basil text-canvas shadow-[var(--shadow-lift)] transition-[scale,translate] duration-300 ease-[var(--ease-out-expo)] group-hover:-translate-y-0.5 group-hover:scale-105">
                <UploadSimple size={20} weight="bold" aria-hidden />
              </span>
              <span>
                <span className="block text-[16px] font-medium text-ink">Drop the guest list here</span>
                <span className="block text-[13px] text-ink-subtle">or click to choose an .xlsx file (up to 2 MB)</span>
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </label>

      <div className="flex flex-wrap items-center gap-3 px-2 pb-2 pt-4">
        <button type="button" className="btn btn-primary" disabled={!file || busy} onClick={submit}>
          {busy ? (
            <TextShimmer duration={1.4} className="[--base-color:#cfe3d7] [--base-gradient-color:#ffffff]">
              Checking the file and inviting guests…
            </TextShimmer>
          ) : (
            "Check file and start RSVPs"
          )}
        </button>
        {file && !busy && (
          <button
            type="button"
            className="btn px-3 text-ink-subtle hover:text-ink"
            onClick={() => {
              choose(null);
              if (input.current) input.current.value = "";
            }}
          >
            <X size={14} weight="bold" aria-hidden /> Clear
          </button>
        )}
      </div>

      <AnimatePresence initial={false}>
        {res && !res.ok && (
          <motion.div key="err" {...reveal} role="alert" className="mx-2 mb-2 rounded-lg bg-danger-soft p-4 text-danger">
            <p className="flex items-center gap-2 text-[14px] font-semibold">
              <WarningCircle size={18} weight="fill" aria-hidden /> Not started. No emails went to guests.
            </p>
            <ul className="mt-2 space-y-1 pl-[26px] text-[13.5px] leading-relaxed">
              {(res.errors ?? ["Something went wrong. Try again."]).map((e, i) => (
                <li key={i} className="list-disc">
                  {e}
                </li>
              ))}
            </ul>
            {res.hostNotified && <p className="mt-2 pl-[26px] text-[13px]">The host has been emailed the same list.</p>}
          </motion.div>
        )}
        {res?.warnings && res.warnings.length > 0 && (
          <motion.div key="warn" {...reveal} className="mx-2 mb-2 rounded-lg bg-wait-soft p-4 text-wait">
            <p className="text-[14px] font-semibold">Worth knowing</p>
            <ul className="mt-1.5 space-y-1 pl-4 text-[13.5px] leading-relaxed">
              {res.warnings.map((w, i) => (
                <li key={i} className="list-disc">
                  {w}
                </li>
              ))}
            </ul>
          </motion.div>
        )}
        {res?.ok && (
          <motion.p key="ok" {...reveal} role="status" className="mx-2 mb-2 flex items-center gap-2 rounded-lg bg-basil-soft p-4 text-[14px] font-medium text-basil-strong">
            <CheckCircle size={18} weight="fill" aria-hidden /> Invitations are going out. Opening the event…
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
