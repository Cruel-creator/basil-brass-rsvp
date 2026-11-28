import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-20 text-center">
      <p className="font-mono text-[13px] text-ink-subtle">404</p>
      <h1 className="mt-3 text-[28px] font-semibold tracking-[-0.03em]">This page isn&apos;t on the guest list</h1>
      <p className="mt-3 text-[14.5px] text-ink-muted">The link may be mistyped, or the event may have been removed.</p>
      <Link href="/" className="btn btn-primary mt-7">
        Back to upload
      </Link>
    </div>
  );
}
