import { cn } from "@/lib/utils";

const STYLES: Record<string, string> = {
  // final statuses
  ATTENDING: "bg-basil-soft text-basil-strong",
  WAITLISTED: "bg-wait-soft text-wait",
  DECLINED: "bg-danger-soft text-danger",
  NO_REPLY: "bg-sunken text-ink-muted",
  // live RSVP states
  YES: "bg-basil-soft text-basil-strong",
  NO: "bg-danger-soft text-danger",
  PENDING: "bg-sunken text-ink-muted",
  CLARIFYING: "bg-wait-soft text-wait",
  NOT_ATTENDING: "bg-danger-soft text-danger",
  // event states
  RUNNING: "bg-basil-soft text-basil-strong",
  CLOSED: "bg-sunken text-ink-muted",
};

const LABELS: Record<string, string> = {
  ATTENDING: "Attending",
  WAITLISTED: "Waitlisted",
  DECLINED: "Declined",
  NO_REPLY: "No reply",
  YES: "Coming",
  NO: "Declined",
  PENDING: "Waiting",
  CLARIFYING: "Asked to clarify",
  NOT_ATTENDING: "Not attending",
  RUNNING: "Collecting RSVPs",
  CLOSED: "Closed",
};

export function StatusChip({ status, className }: { status: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-sm px-2 text-[12px] font-medium",
        STYLES[status] ?? "bg-sunken text-ink-muted",
        className,
      )}
    >
      {status === "RUNNING" && <span className="size-1.5 animate-pulse-soft rounded-full bg-basil" aria-hidden />}
      {LABELS[status] ?? status}
    </span>
  );
}
