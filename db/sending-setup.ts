// The facts lib/send/sending-setup.ts needs to decide whether a workspace has
// picked a way to send: its domains, its own LetterStack address, and this
// user's working Gmail accounts.

import { listMailboxesForUser } from "./connected-mailboxes";
import { listSendingDomains } from "./sending-domains";
import { getSharedSender } from "./shared-sender";
import type { SendingSetupFacts } from "@/lib/send/sending-setup";

export async function getSendingSetupFacts(
  organizationId: string,
  userId: string,
): Promise<SendingSetupFacts & { organizationName: string | null }> {
  const [domains, shared, mailboxes] = await Promise.all([
    listSendingDomains(organizationId),
    getSharedSender(organizationId),
    listMailboxesForUser(userId, organizationId),
  ]);
  return {
    domainCount: domains.length,
    sharedLocalPart: shared?.localPart ?? null,
    activeMailboxCount: mailboxes.filter((m) => m.status === "active").length,
    organizationName: shared?.organizationName ?? null,
  };
}
