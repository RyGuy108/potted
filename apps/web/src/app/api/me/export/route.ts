import { exportFileName, exportFor } from "@/lib/export";
import { currentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Settings → Download my data. Only ever the signed-in person's own records. */
export async function GET() {
  const user = await currentUser();
  if (!user) return new Response("Sign in to download your data.", { status: 401 });
  const now = new Date();
  return new Response(JSON.stringify(exportFor(user, undefined, now), null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="${exportFileName(now)}"`,
      "cache-control": "no-store",
    },
  });
}
