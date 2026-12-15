"use client";

import Link from "next/link";
import { useEffect } from "react";
import { PotMark } from "@/components/PotMark";

/** A page that failed to load. Money already in a pot is safe; this is only the page. */
export default function SiteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("[potted] page error", error.digest ?? "", error);
  }, [error]);
  return (
    <section className="oops">
      <PotMark size={56} />
      <h1>Something went wrong</h1>
      <p>This page didn&rsquo;t load. Your pledges and balances are safe; only the page failed. Try again in a moment.</p>
      {error.digest && <p className="small mono">Error code {error.digest}</p>}
      <div className="row">
        <button type="button" className="btn btn-primary" onClick={() => reset()}>
          Try again
        </button>
        <Link href="/" className="btn btn-ghost">
          Home
        </Link>
      </div>
    </section>
  );
}
