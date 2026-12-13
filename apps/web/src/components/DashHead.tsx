import Link from "next/link";
import type { ReactNode } from "react";
import type { User } from "@/lib/store";
import { Spot, type SpotName } from "./Spot";
import { Wallet } from "./Wallet";
import "./Desk.css";

/**
 * The head of an account page: the title and one line on what the page is
 * for, with an aside (usually the wallet) on the right. No label above the
 * title; the masthead already says where you are.
 */
export function PageHead({ title, lede, aside, art }: { title: ReactNode; lede?: ReactNode; aside?: ReactNode; /** A spot drawing beside the title. */ art?: SpotName }) {
  const text = (
    <div className="page-head-text">
      <h1>{title}</h1>
      {lede && <p className="lede">{lede}</p>}
    </div>
  );
  return (
    <header className="page-head">
      {art ? (
        <div className="page-head-art">
          <Spot name={art} size={96} />
          {text}
        </div>
      ) : (
        text
      )}
      {aside && <div className="page-head-aside">{aside}</div>}
    </header>
  );
}

/** The heading of a climber page (Challenges or Channel), with the wallet. */
export function DashHead({ user, title, lede, art }: { user: User; title: string; lede: string; art?: SpotName }) {
  return <PageHead title={title} lede={lede} aside={<Wallet user={user} />} art={art} />;
}

/** Shown on dashboard pages to anyone who isn't a climber. */
export function NotAClimber({ user }: { user?: User }) {
  return (
    <div className="login">
      <PageHead
        title="Climber dashboard"
        lede={
          user
            ? `This page is for climbers. Your account is for ${user.role === "mod" ? "reviewing disputed clips" : "backing challenges"}.`
            : "Log in to your climber account to open challenges and run attempts."
        }
      />
      {user ? (
        <Link href={user.role === "mod" ? "/reviews" : "/"} className="btn btn-primary">
          {user.role === "mod" ? "Go to reviews" : "Go to my home"}
        </Link>
      ) : (
        <div className="row">
          <Link href="/login" className="btn btn-primary">
            Log in
          </Link>
          <Link href="/signup/climber" className="btn btn-ghost">
            Sign up as a climber
          </Link>
        </div>
      )}
    </div>
  );
}
