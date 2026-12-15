import Link from "next/link";
import { signOutAction } from "@/app/actions";
import { NavLink } from "@/components/NavLink";
import { NotificationBell } from "@/components/NotificationBell";
import { unreadCount } from "@/lib/notifications";
import { ActionButton } from "@/components/ActionButton";
import { Icon } from "@/components/Icon";
import { PotMark } from "@/components/PotMark";
import { hasPublicRecord } from "@/lib/chain";
import { ledger } from "@/lib/ledger";
import { currentUser } from "@/lib/session";
import { supportEmail } from "@/lib/support";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  const support = supportEmail();
  return (
    <>
      <header className="masthead">
        <div className="masthead-row">
          <Link href="/about" className="brand" title="How Potted works">
            <PotMark size={26} />
            <span className="brand-name">Potted</span>
          </Link>
          <nav className="stubs" aria-label="Main">
            <NavLink href="/browse">Browse</NavLink>
            {user?.role === "streamer" && <NavLink href="/dashboard" exact>Challenges</NavLink>}
            {user?.role === "streamer" && <NavLink href="/dashboard/channel">Channel</NavLink>}
            {user?.role === "streamer" && <NavLink href="/analytics">Analytics</NavLink>}
            {user?.role === "fan" && <NavLink href="/garden">My garden</NavLink>}
            {user?.role === "mod" && <NavLink href="/reviews">Reviews</NavLink>}
            <NavLink href="/leaderboard">Leaderboard</NavLink>
          </nav>
          <form className="search" action="/search" role="search">
            <Icon name="search" size={15} />
            <input type="search" name="q" placeholder="Search" aria-label="Search streams or climbers" maxLength={60} />
          </form>
          <div className="session">
            {user ? (
              <>
                <NotificationBell initialUnread={unreadCount(user)} />
                <Link href="/settings" className="session-link">Settings</Link>
                <Link href="/me" className="who" title="Your account">
                  {user.name}
                </Link>
                <ActionButton action={signOutAction} variant="ghost">
                  Sign out
                </ActionButton>
              </>
            ) : (
              <>
                <Link href="/login" className="btn btn-ghost">
                  Log in
                </Link>
                <Link href="/signup" className="btn btn-primary">
                  Sign up
                </Link>
              </>
            )}
          </div>
        </div>
      </header>
      {ledger().kind === "sim" && (
        <p className="test-strip">Test money: balances here are practice numbers kept by Potted, not real money.</p>
      )}
      <main>{children}</main>
      <footer className="site-footer">
        <div className="site-footer-row">
          <span className="brand-name">Potted</span>
          <span>A pilot that runs on test money</span>
          <nav aria-label="Footer">
            <Link href="/about">How it works</Link>
            {hasPublicRecord() && <Link href="/activity">Public record</Link>}
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
            {support && <a href={`mailto:${support}`}>Contact</a>}
          </nav>
        </div>
      </footer>
    </>
  );
}
