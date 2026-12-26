import { guideMarkdown } from "../markdown";
import { markdownResponse } from "../../markdown";

export const dynamic = "force-static";

/** The About page for agents ("For agents" on /about). */
export function GET() {
  return markdownResponse(guideMarkdown());
}
