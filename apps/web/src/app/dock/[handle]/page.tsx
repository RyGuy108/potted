import { Dock } from "@/components/Dock";
import { dockUser } from "@/lib/dock";

export const dynamic = "force-dynamic";

/**
 * The OBS control dock. Climbers copy this link from Your channel and add it
 * in OBS under Docks > Custom Browser Docks.
 */
export default async function DockPage({ params, searchParams }: { params: Promise<{ handle: string }>; searchParams: Promise<{ key?: string }> }) {
  const { handle } = await params;
  const { key } = await searchParams;
  const user = dockUser(handle, key);
  if (!user || !key) {
    return (
      <main className="dock dock-gone">
        <p className="dock-brand">Potted</p>
        <p>This dock link is old or wrong.</p>
        <p className="dock-note">Copy the current link from Your channel on Potted, then paste it into the dock&apos;s URL in OBS.</p>
      </main>
    );
  }
  return <Dock handle={user.handle!} name={user.name} dockKey={key} />;
}
