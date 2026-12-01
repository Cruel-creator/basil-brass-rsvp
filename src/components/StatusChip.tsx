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

const DOTS: Record<string, string> = {
  ATTENDING: "bg-basil", YES: "bg-basil", RUNNING: "bg-basil",
  WAITLISTED: "bg-[#c08a1e]", CLARIFYING: "bg-[#c08a1e]",
  DECLINED: "bg-danger", NO: "bg-danger", NOT_ATTENDING: "bg-danger",
  NO_REPLY: "bg-ink-subtle/60", PENDING: "bg-ink-subtle/60", CLOSED: "bg-ink-subtle/60",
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
        "inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full pl-2 pr-2.5 text-[12px] font-medium",
        STYLES[status] ?? "bg-sunken text-ink-muted",
        className,
      )}
    >
      <span className={cn("size-1.5 rounded-full", DOTS[status] ?? "bg-ink-subtle/60", status === "RUNNING" && "animate-pulse-soft")} aria-hidden />
      {LABELS[status] ?? status}
    </span>
  );
}
