import type { Metadata } from "next";
import { BriefClient } from "@/components/brief/brief-client";

export const metadata: Metadata = { title: "Clinician visit brief · Meridian" };

export default function BriefPage() {
  return <BriefClient />;
}
