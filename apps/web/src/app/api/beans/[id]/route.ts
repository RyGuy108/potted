import { baseOf } from "@/lib/blinks";
import { beanMetadata, getBean } from "@/lib/beans";
import { getUser } from "@/lib/service";

export const dynamic = "force-dynamic";

/** A bean's public metadata, in the shape wallets and explorers read for a compressed NFT's `uri` (see beans.ts). */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const bean = getBean((await params).id);
  if (!bean) return Response.json({ error: "No such bean" }, { status: 404 });
  const climber = getUser(bean.climberId)?.name ?? "a climber";
  return Response.json(beanMetadata(bean, climber, baseOf(request)), {
    headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=3600" },
  });
}
