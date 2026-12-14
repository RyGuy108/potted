import { redirect } from "next/navigation";
import { PageHead } from "@/components/DashHead";
import { RoleChoice } from "@/components/RoleChoice";
import { ROLES } from "@/lib/roles";
import { keeperCodeConfigured } from "@/lib/keeper-code";
import { suggestedHandle } from "@/lib/service";
import { currentUser } from "@/lib/session";

/** A new account says what it is here to do. */
export default async function Welcome({ searchParams }: { searchParams: Promise<{ as?: string }> }) {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (user.onboarded !== false) redirect("/");
  const as = (await searchParams).as;
  const climber = as === "streamer";
  if (as === "mod") {
    return (
      <div className="login">
        <PageHead title="Enter your keeper invite code" lede={`Welcome, ${user.name}. Keepers settle disputed clips. The Potted team gives out invite codes.`} />
        <RoleChoice planter={ROLES.fan} climber={ROLES.streamer} keeper={ROLES.mod} only="mod" />
      </div>
    );
  }
  if (climber) {
    return (
      <div className="login">
        <PageHead title="Claim your stream address" lede={`Welcome, ${user.name}. This is the page you share with your viewers.`} />
        <RoleChoice planter={ROLES.fan} climber={ROLES.streamer} only="streamer" suggested={suggestedHandle(user)} />
      </div>
    );
  }
  return (
    <div className="login">
      <PageHead title="What brings you to the garden?" lede={`Welcome, ${user.name}. Pick one. It decides what you see when you sign in.`} />
      <RoleChoice planter={ROLES.fan} climber={ROLES.streamer} keeper={keeperCodeConfigured() ? ROLES.mod : undefined} suggested={suggestedHandle(user)} />
    </div>
  );
}
