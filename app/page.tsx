import WaitlistPage from "@/components/WaitingListPage";
import { timeZoneCoordinates } from "./api/sky/place";
import { firstViewScript } from "./firstView";

// Picks the picture of the opening view and starts its download before the
// first paint (firstView.ts): on this page only.
const script = firstViewScript(timeZoneCoordinates());

export default function Page() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: script }} />
      <WaitlistPage />
    </>
  );
}
