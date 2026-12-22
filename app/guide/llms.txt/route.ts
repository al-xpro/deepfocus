import { guideMarkdown } from "../markdown";
import { markdownResponse } from "../../markdown";

export const dynamic = "force-static";

/** The field guide for agents ("For agents" on /guide). */
export function GET() {
  return markdownResponse(guideMarkdown());
}
