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

export default async function Home() {
  const cfg = configStatus();
  const events = cfg.database ? await recentEvents() : [];
  const ready = cfg.database && cfg.smtp && cfg.imap;

  return (
    <div className="flex flex-col gap-16 sm:gap-20">
      <section aria-labelledby="start" className="mx-auto w-full max-w-[720px] text-center">
        <h1 id="start" className="text-[40px] font-semibold leading-[1.05] tracking-[-0.035em] sm:text-[56px]">
          Send the list. We&apos;ll chase the RSVPs.
        </h1>
        <p className="mx-auto mt-5 max-w-[54ch] text-[17px] leading-relaxed text-ink-muted">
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

      <section aria-labelledby="flow">
        <h2 id="flow" className="text-[15px] font-semibold tracking-[-0.01em]">
          What happens after you upload
        </h2>
        <HowItWorks />
      </section>

      {events.length > 0 && (
        <section aria-labelledby="recent">
          <div className="flex items-baseline justify-between">
            <h2 id="recent" className="text-[15px] font-semibold tracking-[-0.01em]">
              Recent events
            </h2>
            <span className="text-[13px] text-ink-subtle tnum">{events.length} shown</span>
          </div>
          <ul className="panel mt-3 divide-y divide-hairline overflow-hidden">
            {events.map((e) => (
              <li key={e.id}>
                <Link
                  href={`/events/${e.id}`}
                  className="group grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3.5 no-underline transition-[background-color] duration-150 hover:bg-canvas sm:grid-cols-[1fr_auto_auto] sm:px-5"
                >
                  <span className="truncate text-[14px] font-medium text-ink">{e.name}</span>
                  <span className="hidden text-[13px] text-ink-subtle tnum sm:block">
                    {e.status === "CLOSED" ? "Closed " : "Closes "}
                    {fmtIst(e.closedAt ?? e.closesAt)}
                  </span>
                  <StatusChip status={e.status} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
