import { company } from "~/content/company";

export function GET(): Response {
  const body = ["User-agent: *", "Allow: /", "Disallow: /api/", "Disallow: /thank-you", "", `Sitemap: ${company.siteUrl}/sitemap.xml`, ""].join("\n");
  return new Response(body, {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" },
  });
}
