"use client";

import { Armchair, ChatCircleDots, EnvelopeSimple, FileMagnifyingGlass, PaperPlaneTilt } from "@phosphor-icons/react";
import { AnimatedGroup } from "@/components/motion-primitives/animated-group";

const STEPS = [
  {
    icon: FileMagnifyingGlass,
    title: "Your file is checked first",
    text: "Missing sheets, empty lists, guests without an email or a missing host email stop the run. Nothing goes to guests, and you see exactly what to fix.",
  },
  {
    icon: EnvelopeSimple,
    title: "Every guest is invited once",
    text: "They're asked if they're coming, who they're bringing and any dietary needs. Every subject starts with the event ID.",
  },
  {
    icon: PaperPlaneTilt,
    title: "Silence gets two reminders, at most",
    text: "Unclear answers get one clarifying question. Anyone who declines or asks to be left alone is never emailed again.",
  },
  {
    icon: Armchair,
    title: "Seats go VIPs first, then by reply time",
    text: "Plus-ones take seats too. Whoever doesn't fit is told clearly that they're on the waitlist.",
  },
  {
    icon: ChatCircleDots,
    title: "The host gets one Final headcount",
    text: "Plus an escalation for any VIP who never replied. The caterer is never contacted.",
  },
];

export default function HowItWorks() {
  return (
    <AnimatedGroup
      as="ol"
      asChild="li"
      preset="blur-slide"
      className="relative mt-5 space-y-6 before:absolute before:bottom-3 before:left-[15px] before:top-3 before:w-px before:bg-hairline-strong"
    >
      {STEPS.map(({ icon: Icon, title, text }) => (
        <div key={title} className="relative grid grid-cols-[32px_1fr] gap-4">
          <span className="relative z-10 grid size-8 place-items-center rounded-md bg-surface text-basil shadow-[var(--shadow-card)]">
            <Icon size={17} weight="duotone" aria-hidden />
          </span>
          <div className="pt-1">
            <h3 className="text-[14px] font-medium tracking-[-0.005em] text-ink">{title}</h3>
            <p className="mt-1 max-w-[44ch] text-[13.5px] leading-relaxed text-ink-subtle">{text}</p>
          </div>
        </div>
      ))}
    </AnimatedGroup>
  );
}
