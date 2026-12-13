"use client";

import { LearnerDashboard } from "@/components/learner/learner-dashboard";

// The sidebar, user menu and plan badge come from `LearnerShell` (see layout.tsx).
export default function DashboardPage() {
  return (
    <div className="mx-auto max-w-[1400px] px-4 pb-12 pt-2 sm:px-8 sm:pt-4">
      <LearnerDashboard />
    </div>
  );
}
