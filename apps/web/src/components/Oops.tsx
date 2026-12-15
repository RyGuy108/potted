import Link from "next/link";
import { PotMark } from "./PotMark";

/** The page shown when a link leads nowhere. */
export function NotFoundPage() {
  return (
    <section className="oops">
      <PotMark size={56} />
      <h1>Nothing grows here</h1>
      <p>This page doesn&rsquo;t exist, or the challenge or profile was removed. Check the link, or find something live to back.</p>
      <div className="row">
        <Link href="/browse" className="btn btn-primary">
          Browse live challenges
        </Link>
        <Link href="/" className="btn btn-ghost">
          Home
        </Link>
      </div>
    </section>
  );
}
