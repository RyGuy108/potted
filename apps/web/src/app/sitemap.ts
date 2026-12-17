import type { MetadataRoute } from "next";
import { sitemapFor } from "@/lib/seo";
import { publicBase } from "@/lib/url";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return sitemapFor(await publicBase());
}
