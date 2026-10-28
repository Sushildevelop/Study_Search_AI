import { RequireAuth } from "@/components/auth/require-auth";

export default function StaffLayout({ children }: { children: React.ReactNode }) {
  return <RequireAuth roles={["STAFF", "ADMIN"]}>{children}</RequireAuth>;
}
