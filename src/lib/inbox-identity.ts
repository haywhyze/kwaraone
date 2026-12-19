// Who an inbox belongs to. Today that is the anonymous resident: the server reads the resident
// cookie, and this device keeps one read list.
//
// HOOK for the demo sign-in profile (branch `identity`): when it merges, change only this file.
//   1. inboxOwner() returns the signed-in profile's id from its localStorage entry, so each
//      profile on a shared phone gets its own read list (the key below already includes the owner).
//   2. If profiles own reports, requests or posts on the server, pass that id to /api/inbox from
//      inboxQuery() and read it in src/lib/inbox.ts inboxFor(), next to the session.
// Nothing here depends on that branch.

export const ANONYMOUS = "anon";

/** The owner of the read list on this device. */
export function inboxOwner(): string {
	return ANONYMOUS;
}

/** Extra query for /api/inbox. Empty while the anonymous cookie is the only identity. */
export function inboxQuery(): string {
	return "";
}

export const readKey = (owner = inboxOwner()) => `kwaraone.inbox.read.v1:${owner}`;
