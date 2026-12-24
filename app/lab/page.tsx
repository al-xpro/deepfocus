import type { Metadata } from "next";
import { notFound } from "next/navigation";
import LabPage from "@/components/lab/LabPage";

export const metadata: Metadata = { title: "Ocean lab", robots: { index: false, follow: false } };

/** The new ocean, for trying it locally: never on the live site (LAB=1 allows it in a local production build). */
export default function Page() {
  if (process.env.NODE_ENV === "production" && process.env.LAB !== "1") notFound();
  return <LabPage />;
}
