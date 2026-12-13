import { ConnectCode } from "@/components/ConnectCode";
import { PageHead } from "@/components/DashHead";
import { SignInPanel } from "@/components/SignInPanel";
import { currentUser, extToken } from "@/lib/session";

/** Hands a signed-in account's token to the browser extension. */
export default async function Connect() {
  const user = await currentUser();
  if (!user) {
    return (
      <>
        <PageHead title="Sign in to connect the extension" />
        <SignInPanel title="Sign in, then come back to this tab" />
      </>
    );
  }
  return (
    <>
      <PageHead
        title={`Connected as ${user.name}`}
        lede="The Potted extension picks this up on its own. You can close this tab."
      />
      <ConnectCode token={extToken(user.id)} />
    </>
  );
}
