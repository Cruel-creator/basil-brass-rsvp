// Generates workbooks in the brief's template format (download link + tests).

import ExcelJS from "exceljs";

export interface TemplateGuest {
  guest_id: string;
  name: string;
  email: string;
  vip: string;
}
export interface TemplateEvent {
  event_id: string;
  event_name: string;
  venue_capacity: number | string;
  host_email: string;
  reminder_gap_minutes: number | string;
  rsvp_window_minutes: number | string;
}

export async function buildWorkbook(
  guests: TemplateGuest[],
  event: TemplateEvent | null,
  opts: { omitGuests?: boolean; omitEvent?: boolean; extraEventRows?: TemplateEvent[] } = {},
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  if (!opts.omitGuests) {
    const ws = wb.addWorksheet("Guests");
    ws.addRow(["guest_id", "name", "email", "vip"]);
    for (const g of guests) ws.addRow([g.guest_id, g.name, g.email, g.vip]);
    ws.columns.forEach((c) => (c.width = 26));
  }
  if (!opts.omitEvent) {
    const ws = wb.addWorksheet("Event");
    ws.addRow([
      "event_id",
      "event_name",
      "venue_capacity",
      "host_email",
      "reminder_gap_minutes",
      "rsvp_window_minutes",
    ]);
    for (const e of [...(event ? [event] : []), ...(opts.extraEventRows ?? [])]) {
      ws.addRow([e.event_id, e.event_name, e.venue_capacity, e.host_email, e.reminder_gap_minutes, e.rsvp_window_minutes]);
    }
    ws.columns.forEach((c) => (c.width = 24));
  }
  const ab = await wb.xlsx.writeBuffer();
  return Buffer.from(ab as ArrayBuffer);
}

export function sampleTemplate() {
  return buildWorkbook(
    [{ guest_id: "G001", name: "Neha Joshi", email: "neha.joshi@example.com", vip: "Yes" }],
    {
      event_id: "EV-01",
      event_name: "Annual Client Dinner",
      venue_capacity: 60,
      host_email: "host@example.com",
      reminder_gap_minutes: 15,
      rsvp_window_minutes: 45,
    },
  );
}
