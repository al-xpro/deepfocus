import { markdownResponse, notFoundMarkdown, pageMarkdown } from "../../markdown";

/**
 * Every page as Markdown, for whoever asks for it at the page's own address with
 * `Accept: text/markdown` (the rewrites in next.config.ts), and a Markdown 404
 * for an address that has none. `Vary` keeps the two answers of one address
 * apart in any cache on the way.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  const { path = [] } = await params;
  const body = pageMarkdown(`/${path.join("/")}`);
  const headers = { Vary: "Accept", "Cache-Control": "public, max-age=0, s-maxage=86400, stale-while-revalidate=604800" };
  return body ? markdownResponse(body, { headers }) : markdownResponse(notFoundMarkdown(), { status: 404, headers });
}
