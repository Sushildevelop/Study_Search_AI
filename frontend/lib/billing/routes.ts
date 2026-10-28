export const BILLING_ROUTES = {
  pricing: "/pricing",
  billing: "/billing",
  /** Where the pricing page sends customers who need to sign in first; the billing page opens the upgrade. */
  upgrade: "/billing?upgrade=1",
  admin: "/admin/billing",
} as const;
