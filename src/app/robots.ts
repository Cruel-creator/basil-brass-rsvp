import type { MetadataRoute } from "next";

/** Event pages show guest names: keep them (and the API) out of search engines. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/events/", "/api/"] }],
    sitemap: "https://basil-brass-rsvp-ecru.vercel.app/sitemap.xml",
  };
}
