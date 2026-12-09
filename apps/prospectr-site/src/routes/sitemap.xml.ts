import { company } from "~/content/company";
import { indexablePaths } from "~/content/sitemap";

export function GET(): Response {
  const urls = indexablePaths(!company.legalDraft)
    .map((path) => `  <url><loc>${company.siteUrl}${path === "/" ? "/" : path}</loc></url>`)
    .join("\n");
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  return new Response(body, {
    headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" },
  });
}
