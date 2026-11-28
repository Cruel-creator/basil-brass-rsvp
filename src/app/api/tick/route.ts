import { NextResponse } from "next/server";
import { getDeps } from "@/lib/deps";
import { tick } from "@/lib/engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Safe to call often and concurrently: every event is locked while processed and
// every email has a unique outbox key, so nothing is ever sent twice.
async function run() {
  try {
    const deps = await getDeps();
    const result = await tick(deps);
    return NextResponse.json({ ok: true, at: new Date().toISOString(), ...result });
  } catch (err) {
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
