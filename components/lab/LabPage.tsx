"use client";

import dynamic from "next/dynamic";
import WaitlistPage from "../WaitingListPage";
import WindControl from "./WindControl";

const LabCanvas = dynamic(() => import("./LabCanvas"), { ssr: false, loading: () => null });

/** The page itself, over the WebGPU scene. */
export default function LabPage() {
  return <WaitlistPage SceneView={LabCanvas} skyControls={<WindControl />} />;
}
