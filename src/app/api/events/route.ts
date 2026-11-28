import { NextResponse } from "next/server";
import { ConfigError, getDeps } from "@/lib/deps";
import { createEventFromUpload } from "@/lib/engine";
import { MAX_FILE_BYTES } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Upload a roster workbook and start the RSVP run. */
export async function POST(req: Request) {
  try {
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return NextResponse.json({ ok: false, errors: ["Please upload the file as multipart form data (field name: file)."] }, { status: 400 });
    }
    const file = form.get("file");
    if (!file || typeof file === "string") {
      return NextResponse.json({ ok: false, errors: ["No file was uploaded. Choose your .xlsx guest list."] }, { status: 400 });
    }
    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json({ ok: false, errors: [`The file is larger than ${MAX_FILE_BYTES / 1024 / 1024} MB.`] }, { status: 400 });
    }
    const buf = Buffer.from(await file.arrayBuffer());
    const deps = await getDeps();
    const result = await createEventFromUpload(deps, buf, file.name || "upload.xlsx");
    return NextResponse.json(result, { status: result.ok ? 200 : 422 });
  } catch (err) {
    const status = err instanceof ConfigError ? 503 : 500;
    return NextResponse.json(
      { ok: false, errors: [`Server problem: ${(err as Error).message.replace(/\.$/, "")}. Nothing was sent to guests.`] },
      { status },
    );
  }
}

/** Recent events (for the home page). */
export async function GET() {
  try {
    const deps = await getDeps();
    const events = await deps.store.listEvents(20);
    return NextResponse.json({
      ok: true,
      events: events.map((e) => ({
        id: e.id,
        eventCode: e.eventCode,
        name: e.name,
        status: e.status,
        closesAt: e.closesAt,
        createdAt: e.createdAt,
      })),
    });
  } catch (err) {
    return NextResponse.json({ ok: false, events: [], error: (err as Error).message }, { status: 200 });
  }
}
