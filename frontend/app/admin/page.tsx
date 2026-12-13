import type { Metadata } from "next";
import { AdminDashboardView } from "@/components/admin/dashboard/admin-dashboard";

export const metadata: Metadata = { title: "Admin dashboard — StudySearch AI" };

export default function AdminDashboardPage() {
  return <AdminDashboardView />;
}
