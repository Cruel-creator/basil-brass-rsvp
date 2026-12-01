import type { Metadata } from "next";
import EventView from "./EventView";

export const dynamic = "force-dynamic";

// Static metadata stays in <head> (async metadata gets streamed into <body>).
// The page sets the event's own name as the title once it loads; next.config.ts
// also sends X-Robots-Tag: noindex for /events/, because these pages list guests.
export const metadata: Metadata = {
  title: "Event RSVPs",
  robots: { index: false, follow: false },
};

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EventView id={id} />;
}
