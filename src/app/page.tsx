import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { StatusChip } from "@/components/StatusChip";
import { configStatus, getDeps } from "@/lib/deps";
import { fmtIst } from "@/lib/templates";
import HowItWorks from "./HowItWorks";
import UploadForm from "./UploadForm";

export const dynamic = "force-dynamic";

async function recentEvents() {
  try {
    const deps = await getDeps();
    return await deps.store.listEvents(8);
  } catch {
    return [];
  }
}

/** "1 Dec" parts for the date tile, in India time. */
function dayMonth(iso: string | null) {
  if (!iso) return { day: "–", month: "" };
  const d = new Date(iso);
  const part = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", ...o }).format(d);
  return { day: part({ day: "numeric" }), month: part({ month: "short" }) };
}

export default async function Home() {
  const cfg = configStatus();
  const events = cfg.database ? await recentEvents() : [];
  const ready = cfg.database && cfg.smtp && cfg.imap;

  return (
    <div className="flex flex-col gap-16 sm:gap-20">
      <section aria-labelledby="start" className="mx-auto w-full max-w-[720px] text-center">
        <h1 id="start" className="font-display text-[44px] font-[450] leading-[1.02] tracking-[-0.03em] text-ink sm:text-[72px]">
          <span className="block">Send the list.</span>
          <span className="block italic text-basil">We&apos;ll chase the RSVPs.</span>
        </h1>
        <p className="mx-auto mt-6 max-w-[54ch] text-[17px] leading-relaxed text-ink-muted">
          Upload one event&apos;s guest list. We email every guest, chase the ones who don&apos;t reply, read their answers,
          keep to the venue&apos;s capacity, and send the host one <span className="font-medium text-ink">Final headcount</span>{" "}
          with a dietary summary when RSVPs close.
        </p>

        {!ready && (
          <div role="status" className="mt-8 rounded-lg bg-danger-soft px-4 py-3 text-left text-[14px] text-danger">
            Uploads can&apos;t start yet: the server is missing {cfg.missing.join(", ")}.
          </div>
        )}

        <div className="mt-10 text-left">
          <UploadForm />
        </div>

        <p className="mt-4 text-[13px] text-ink-subtle">
          Need the format?{" "}
          <a href="/api/template" className="font-medium text-basil underline hover:text-basil-strong">
            Download the Excel template
          </a>
        </p>
      </section>

      <section aria-labelledby="flow" className="relative overflow-hidden rounded-[24px] bg-basil-deep px-6 py-9 text-canvas shadow-[var(--shadow-lift)] sm:px-10 sm:py-12">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(640px_300px_at_100%_0%,rgb(195_154_60/0.16),transparent_70%),radial-gradient(520px_280px_at_0%_100%,rgb(63_138_100/0.28),transparent_70%)]"
          aria-hidden
        />
        <h2 id="flow" className="font-display relative text-[28px] font-[450] leading-tight tracking-[-0.02em] sm:text-[34px]">
          What happens after you upload
        </h2>
        <HowItWorks />
      </section>

      {events.length > 0 && (
        <section aria-labelledby="recent">
          <div className="flex items-baseline justify-between">
            <h2 id="recent" className="card-title">
              Recent events
            </h2>
            <span className="text-[13px] text-ink-subtle tnum">{events.length} shown</span>
          </div>
          <ul className="panel mt-4 divide-y divide-hairline overflow-hidden">
            {events.map((e) => {
              const when = dayMonth(e.closedAt ?? e.closesAt ?? e.createdAt);
              const live = e.status === "RUNNING";
              return (
                <li key={e.id}>
                  <Link
                    href={`/events/${e.id}`}
                    className="group grid grid-cols-[44px_1fr_auto] items-center gap-x-4 px-4 py-3 no-underline transition-[background-color] duration-200 hover:bg-basil-soft/45 sm:grid-cols-[44px_1fr_auto_20px] sm:px-5"
                  >
                    <span
                      className={
                        live
                          ? "grid size-11 place-content-center rounded-lg bg-basil text-center text-canvas shadow-[var(--shadow-card)]"
                          : "grid size-11 place-content-center rounded-lg bg-sunken text-center text-ink shadow-[inset_0_0_0_1px_var(--color-hairline)] transition-colors duration-200 group-hover:bg-surface"
                      }
                      aria-hidden
                    >
                      <span className="font-display text-[19px] font-medium leading-none tnum">{when.day}</span>
                      <span className={live ? "mt-0.5 text-[9.5px] font-semibold uppercase tracking-[0.08em] text-basil-tint" : "mt-0.5 text-[9.5px] font-semibold uppercase tracking-[0.08em] text-ink-subtle"}>
                        {when.month}
                      </span>
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[14.5px] font-medium text-ink">{e.name}</span>
                      <span className="mt-0.5 block truncate text-[12.5px] text-ink-subtle tnum">
                        {e.status === "CLOSED" ? "Closed " : "Closes "}
                        {fmtIst(e.closedAt ?? e.closesAt)}
                      </span>
                    </span>
                    <StatusChip status={e.status} />
                    <ArrowRight
                      size={16}
                      className="hidden text-ink-subtle transition-[translate,color] duration-200 ease-[var(--ease-out-expo)] group-hover:translate-x-1 group-hover:text-basil sm:block"
                      aria-hidden
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
