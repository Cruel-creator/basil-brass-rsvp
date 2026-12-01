const STEPS = [
  {
    title: "Your file is checked first",
    text: "Missing sheets, empty lists, guests without an email or a missing host email stop the run. Nothing goes to guests, and you see exactly what to fix.",
  },
  {
    title: "Every guest is invited once",
    text: "They're asked if they're coming, who they're bringing and any dietary needs. Every subject starts with the event ID.",
  },
  {
    title: "Silence gets two reminders, at most",
    text: "Unclear answers get one clarifying question. Anyone who declines or asks to be left alone is never emailed again.",
  },
  {
    title: "Seats go VIPs first, then by reply time",
    text: "Plus-ones take seats too. Whoever doesn't fit is told clearly that they're on the waitlist.",
  },
  {
    title: "The host gets one Final headcount",
    text: "Plus an escalation for any VIP who never replied. The caterer is never contacted.",
  },
];

/** The five steps on the deep basil band: brass numerals carry the order, a hairline carries the flow. */
export default function HowItWorks() {
  return (
    <ol className="relative mt-8 grid gap-x-8 gap-y-7 sm:grid-cols-2 lg:grid-cols-5">
      {STEPS.map(({ title, text }, i) => (
        <li
          key={title}
          className="group relative animate-rise border-t border-basil-deep-line pt-5"
          style={{ animationDelay: `${i * 80}ms` }}
        >
          <span
            className="absolute -top-px left-0 h-px w-10 bg-brass-bright transition-[width] duration-500 ease-[var(--ease-out-expo)] group-hover:w-full"
            aria-hidden
          />
          <span className="font-display block text-[34px] font-[400] italic leading-none text-brass-bright tnum" aria-hidden>
            {i + 1}
          </span>
          <h3 className="mt-4 text-[15px] font-medium leading-snug tracking-[-0.005em] text-canvas">
            <span className="sr-only">{i + 1}. </span>
            {title}
          </h3>
          <p className="mt-2 max-w-[44ch] text-[13.5px] leading-relaxed text-basil-tint">{text}</p>
        </li>
      ))}
    </ol>
  );
}
