import { NextResponse } from "next/server";
import { getDeps } from "@/lib/deps";
import { eventView } from "@/lib/view";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ ok: false, error: "Unknown event." }, { status: 404 });
    const deps = await getDeps();
    const b = await deps.store.loadBundle(id);
    if (!b) return NextResponse.json({ ok: false, error: "Unknown event." }, { status: 404 });
    return NextResponse.json({ ok: true, ...eventView(b) });
  } catch (err) {
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }
}
