import type { Metadata } from "next";
import { getDeps } from "@/lib/deps";
import EventView from "./EventView";

export const dynamic = "force-dynamic";

// Each event page is titled with the event's name and kept out of search results,
// because it lists guests.
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  let title = "Event";
  try {
    if (/^[0-9a-f-]{36}$/i.test(id)) {
      const b = await (await getDeps()).store.loadBundle(id);
      if (b) title = `${b.event.name} RSVPs`;
    }
  } catch {
    // Metadata must never break the page; fall back to the generic title.
  }
  return { title, robots: { index: false, follow: false } };
}

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EventView id={id} />;
}
