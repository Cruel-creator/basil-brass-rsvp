import type { MetadataRoute } from "next";

/** Only the upload page is public; event pages are private and excluded (see robots.ts). */
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: "https://basil-brass-rsvp-ecru.vercel.app/", changeFrequency: "monthly", priority: 1 }];
}
