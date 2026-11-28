import { redirect } from "next/navigation";

import { getDefaultOrganizationForUser } from "@/db/organizations";
import { currentUserId } from "@/lib/auth-helpers";

import { OnboardingForm } from "./onboarding-form";

// Onboarding is only for someone with no workspace yet. Anyone who already
// belongs to one (they made it earlier, or joined through an invite) goes
// straight to the dashboard instead of being offered a second workspace that
// the plan limit would then refuse. Extra workspaces are made from the
// dashboard's workspace switcher.
export default async function OnboardingPage() {
  const userId = await currentUserId();
  if (!userId) redirect("/login?callbackUrl=%2Fonboarding");

  const organization = await getDefaultOrganizationForUser(userId);
  if (organization) redirect("/dashboard");

  return <OnboardingForm />;
}
