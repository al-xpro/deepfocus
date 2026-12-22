import { llmsText, markdownResponse } from "../markdown";

export const dynamic = "force-static";

/** The site for agents ("For agents" in the footers). */
export function GET() {
  return markdownResponse(llmsText());
}
