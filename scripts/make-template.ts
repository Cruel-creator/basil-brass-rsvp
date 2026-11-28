// Builds a test roster using plus-addresses of an inbox you own, so you can play
// every guest yourself. Usage: npm run make:template -- you@gmail.com host@gmail.com
import { writeFileSync } from "node:fs";
import { buildWorkbook } from "../src/lib/template-xlsx";

const [guestBase, host] = process.argv.slice(2);
if (!guestBase || !host || !guestBase.includes("@")) {
  console.error("Usage: npm run make:template -- <your-inbox@gmail.com> <host-email>");
  process.exit(1);
}
const [user, domain] = guestBase.split("@");
const vips = new Set(["G001", "G004"]);
const guests = Array.from({ length: 8 }, (_, i) => {
  const id = `G${String(i + 1).padStart(3, "0")}`;
  return { guest_id: id, name: `Test Guest ${i + 1}`, email: `${user}+${id.toLowerCase()}@${domain}`, vip: vips.has(id) ? "Yes" : "No" };
});
const buf = await buildWorkbook(guests, {
  event_id: "EV-TEST",
  event_name: "Demo Dinner",
  venue_capacity: 6,
  host_email: host,
  reminder_gap_minutes: 5,
  rsvp_window_minutes: 15,
});
writeFileSync("test-roster.xlsx", buf);
console.log("Wrote test-roster.xlsx (8 guests, capacity 6, 5-min reminders, 15-min window).");
