import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { Suspense } from "react";
import { StatusChip } from "@/components/StatusChip";
import { configStatus, getDeps } from "@/lib/deps";
import { type EventCard, eventCard } from "@/lib/view";
import HowItWorks from "./HowItWorks";
import UploadForm from "./UploadForm";

export const dynamic = "force-dynamic";

/** Recent events with the numbers each card shows (replies, seats, who's seated). */
async function recentEvents() {
  try {
    const deps = await getDeps();
    const events = await deps.store.listEvents(6);
    return await Promise.all(
      events.map(async (e) => {
        const b = await deps.store.loadBundle(e.id).catch(() => null);
        return { event: e, card: b ? eventCard(b) : null };
      }),
    );
  } catch {
    return [];
  }
}

const shortDate = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" }).format(new Date(iso)) : "";
const shortTime = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso)) : "";

function initials(name: string) {
  const p = name.trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] ?? "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase() || "?";
}

/** Up to three faces of who is seated, then "+N". */
function Faces({ people, dark }: { people: EventCard["people"]; dark: boolean }) {
  const shown = people.slice(0, 3);
  const more = people.length - shown.length;
  if (!people.length) return <span className={dark ? "text-[12.5px] text-basil-tint" : "text-[12.5px] text-ink-subtle"}>No one seated yet</span>;
  const ring = dark ? "ring-basil-deep" : "ring-surface";
  return (
    <span className="flex">
      {shown.map((p, i) => (
        <span
          key={i}
          title={p.name}
          className={[
            "-ml-2 grid size-8 place-items-center rounded-full text-[11px] font-semibold ring-2 first:ml-0",
            ring,
            p.vip ? "bg-brass-soft text-brass" : dark ? "bg-[#2c5a43] text-basil-tint" : "bg-basil-soft text-basil-strong",
          ].join(" ")}
        >
          {initials(p.name)}
        </span>
      ))}
      {more > 0 && (
        <span className={["-ml-2 grid size-8 place-items-center rounded-full text-[11px] font-semibold ring-2", ring, dark ? "bg-[#24493a] text-basil-tint" : "bg-sunken text-ink-subtle"].join(" ")}>
          +{more}
        </span>
      )}
    </span>
  );
}

/** Streams in after the page shell, so the landing page never waits on the database. */
async function RecentEvents() {
  const events = await recentEvents();
  if (!events.length) return null;
  return (
        <section aria-labelledby="recent">
          <div className="flex items-baseline justify-between">
            <h2 id="recent" className="card-title">
              Recent events
            </h2>
            <span className="text-[13px] text-ink-subtle tnum">{events.length} shown</span>
          </div>
          <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {events.map(({ event: e, card }, i) => {
              const live = e.status === "RUNNING";
              const pct = card && card.guests ? Math.round((card.replied / card.guests) * 100) : 0;
              return (
                <li key={e.id} className="animate-rise" style={{ animationDelay: `${i * 60}ms` }}>
                  <Link
                    href={`/events/${e.id}`}
                    className={[
                      "group relative flex h-full flex-col overflow-hidden rounded-[var(--radius-xl)] p-5 no-underline",
                      "transition-[translate,box-shadow] duration-300 ease-[var(--ease-out-expo)] hover:-translate-y-1",
                      live
                        ? "bg-basil-deep text-canvas shadow-[var(--shadow-lift)]"
                        : "bg-surface text-ink shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-lift)]",
                    ].join(" ")}
                  >
                    {live && (
                      <span
                        className="pointer-events-none absolute inset-0 bg-[radial-gradient(360px_200px_at_100%_0%,rgb(195_154_60/0.2),transparent_70%)]"
                        aria-hidden
                      />
                    )}
                    <span className="relative flex items-center justify-between gap-3">
                      {live ? (
                        <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-[rgb(201_223_210/0.14)] px-2.5 text-[12px] font-medium text-basil-tint">
                          <i className="block size-1.5 animate-pulse-soft rounded-full bg-[#7fd1a4]" aria-hidden />
                          Collecting RSVPs
                        </span>
                      ) : (
                        <StatusChip status={e.status} />
                      )}
                      <span className={["text-[12.5px] tnum", live ? "text-basil-tint" : "text-ink-subtle"].join(" ")}>
                        {live ? (e.closesAt ? `closes ${shortTime(e.closesAt)}` : "starting") : shortDate(e.closedAt ?? e.createdAt)}
                      </span>
                    </span>

                    <span className="font-display relative mt-4 line-clamp-2 text-[21px] font-[450] leading-[1.15] tracking-[-0.015em]">{e.name}</span>

                    {card && (
                      <>
                        <span className="relative mt-auto flex items-end justify-between gap-3 pt-6">
                          <Faces people={card.people} dark={live} />
                          <span className="text-right">
                            <span className="font-display block text-[32px] leading-none tnum">{card.seated}</span>
                            <span className={["mt-1 block text-[12px] tnum", live ? "text-basil-tint" : "text-ink-subtle"].join(" ")}>
                              of {card.capacity} seats{live ? " so far" : ""}
                            </span>
                          </span>
                        </span>
                        <span className={["relative mt-4 block h-1.5 overflow-hidden rounded-full", live ? "bg-[rgb(201_223_210/0.15)]" : "bg-sunken"].join(" ")} aria-hidden>
                          <span className={["block h-full rounded-full", live ? "bg-brass-bright" : "bg-basil"].join(" ")} style={{ width: `${pct}%` }} />
                        </span>
                        <span className={["relative mt-2 flex items-center justify-between text-[12.5px] tnum", live ? "text-basil-tint" : "text-ink-subtle"].join(" ")}>
                          {card.replied} of {card.guests} replied
                          <ArrowRight
                            size={15}
                            className={["transition-[translate,color] duration-300 ease-[var(--ease-out-expo)] group-hover:translate-x-1", live ? "group-hover:text-canvas" : "group-hover:text-basil"].join(" ")}
                            aria-hidden
                          />
                        </span>
                      </>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
  );
}

function RecentSkeleton() {
  return (
    <section aria-label="Loading recent events" aria-busy="true">
      <div className="h-5 w-36 animate-skeleton rounded-md bg-hairline" />
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="panel h-[214px] animate-skeleton" />
        ))}
      </div>
    </section>
  );
}

export default function Home() {
  const cfg = configStatus();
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

      {cfg.database && (
        <Suspense fallback={<RecentSkeleton />}>
          <RecentEvents />
        </Suspense>
      )}
    </div>
  );
}
