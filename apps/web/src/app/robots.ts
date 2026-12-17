import type { MetadataRoute } from "next";
import { robotsFor } from "@/lib/seo";
import { publicBase } from "@/lib/url";

export default async function robots(): Promise<MetadataRoute.Robots> {
  return robotsFor(await publicBase());
}
