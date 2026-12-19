// Who an inbox belongs to. Today that is the anonymous resident: the server reads the resident
// cookie, and this device keeps one read list.
//
// HOOK for the demo sign-in profile (src/lib/auth/client.ts, merged to main after this was
// written). It is not used here yet, on purpose: a profile has no id of its own, and reports,
// bookings and board posts are still owned by the cookie, so the inbox is the same signed in or out.
// When profiles own rows on the server, change only this file:
//   1. inboxOwner() returns an id from currentProfile(), so each profile on a shared phone gets
//      its own read list (the key below already includes the owner).
//   2. inboxQuery() passes what the server needs to /api/inbox, and inboxFor() in
//      src/lib/inbox.ts reads it next to the session.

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
