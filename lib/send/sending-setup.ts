// Whether a workspace has picked a way to send, and whether to show the
// "How will you send your newsletters?" chooser on the Domains page.
//
// Every workspace can send from the platform default (MAIL_FROM) without any
// setup, so "has a sender" here means "has made a choice": a connected
// domain, its own LetterStack address, or a working Gmail account.
//
// Pure (no database, no request) so it can be unit tested.

export type SendingSetupFacts = {
  /** Domains connected to the workspace, verified or still pending. */
  domainCount: number;
  /** The workspace's own local part on the shared domain, if it claimed one. */
  sharedLocalPart: string | null;
  /** This user's connected Gmail accounts that can send right now. */
  activeMailboxCount: number;
};

/**
 * A pending domain counts: the person has already chosen to send from their
 * domain and is waiting on DNS, so asking them again would be noise. The
 * Domains page shows the records they still need to add.
 */
export function hasChosenSender(facts: SendingSetupFacts): boolean {
  return (
    facts.domainCount > 0 ||
    Boolean(facts.sharedLocalPart) ||
    facts.activeMailboxCount > 0
  );
}

export type ChooserContext = {
  hasSender: boolean;
  /** Owners and admins. Members can't connect domains or claim an address. */
  canManage: boolean;
  /** "Skip for now" was pressed in this workspace on this browser. */
  skipped: boolean;
  /** Opened on purpose (?setup=1), for example from the dashboard checklist. */
  forced: boolean;
  /** Back from Google's consent screen (?gmail=…): show the page and its notice. */
  returningFromGmail: boolean;
};

export function shouldShowSendingChooser(context: ChooserContext): boolean {
  if (!context.canManage || context.returningFromGmail) return false;
  if (context.forced) return true;
  return !context.hasSender && !context.skipped;
}

/** localStorage key for "Skip for now", per workspace. */
export function sendingSetupSkipKey(organizationId: string): string {
  return `letterstack:sending-setup-skipped:${organizationId}`;
}
