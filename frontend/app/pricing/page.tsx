import type { Metadata } from "next";
import { PricingView } from "@/components/billing/pricing-view";

export const metadata: Metadata = {
  title: "Pricing — StudySearch AI",
  description: "Learn free every day, or go Pro for more NCERT-grounded AI questions. Start with a free trial and cancel any time.",
};

export default function PricingPage() {
  return <PricingView />;
}
