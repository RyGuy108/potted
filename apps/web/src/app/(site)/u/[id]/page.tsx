import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { getUser, planterStats } from "@/lib/service";
import { currentUser } from "@/lib/session";
import { ReportButton } from "@/components/ReportButton";
import { Avatar } from "@/components/Avatar";
import { AccountProfile } from "@/components/AccountProfile";
import { BadgeGrid } from "@/components/BadgeGrid";
import { BeanList } from "@/components/Beans";
import { beansOf } from "@/lib/beans";
import "@/components/Desk.css";

export const metadata = { title: "Community profile · Potted", robots: { index: false } };

export default async function Profile({ params }: { params: Promise<{ id: string }> }) {
  const user = getUser((await params).id);
  if (!user) notFound();
  if (user.role === "streamer" && user.handle) redirect(`/s/${user.handle}`);
  const viewer = await currentUser();
  const own = viewer?.id === user.id;
  if (!own && !user.profile?.publicProfile) notFound();

  const garden = user.role === "fan" ? planterStats(user) : undefined;
  // The refund badge discloses a financial outcome. Only show earned achievement badges.
  const achievements = garden?.badges.filter(badge => badge.earned && badge.id !== "money-back") ?? [];
  const beans = garden ? beansOf(user.id) : [];

  return (
    <>
      <div className="row between wrap">
        <div className="account-profile-heading">
          <Avatar name={user.name} handle={user.id} src={user.profile?.avatarUrl} />
          <div>
            <h1>{user.name}</h1>
            <p className="muted">
              {user.role === "mod" ? "Keeper" : "Planter"}
              {garden ? ` · Level ${garden.level.index + 1}, ${garden.level.name}` : ""}
            </p>
          </div>
        </div>
        {own && <Link href="/settings" className="btn btn-ghost">Edit profile</Link>}
      </div>
      {own && !user.profile?.publicProfile && (
        <p className="settings-notice">Only you can see this profile. Publish it in Settings when you’re ready.</p>
      )}
      <AccountProfile user={user} />
      {garden && (
        <section className="public-garden">
          <h2>Earned badges</h2>
          {achievements.length ? <BadgeGrid badges={achievements} /> : <p className="muted">No achievement badges yet.</p>}
        </section>
      )}
      {beans.length > 0 && (
        <section className="public-garden" aria-labelledby="beans-title">
          <h2 id="beans-title">Beans</h2>
          <p className="muted small">One for every challenge {user.name} backed that was completed.</p>
          {/* What a planter put in stays on their own garden page. */}
          <BeanList beans={beans} amount={false} />
        </section>
      )}
      {viewer && !own && <ReportButton kind="user" id={user.id} what="this profile" />}
    </>
  );
}
