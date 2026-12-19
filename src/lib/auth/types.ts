// Demo identity. One provider interface, so real phone OTP is a second provider and nothing else moves.

/** What the phone-verification step needs. The demo provider is in demo-provider.ts; a real SMS provider would be a second file with the same shape. */
export interface PhoneAuthProvider {
	id: string;
	/** True when no SMS is sent and nothing is checked against a real phone. The UI says so. */
	demo: boolean;
	/** Starts verification. A real provider texts the code and returns nothing; the demo returns the code to show on screen. */
	requestCode(phone: string): Promise<{ demoCode?: string }>;
	/** Checks the code the person typed. */
	verifyCode(phone: string, code: string): Promise<boolean>;
}

/** Kept in localStorage on the device. The phone number never leaves the device. */
export type Profile = {
	name: string;
	area: string;
	phone: string;
	/** Short reference to this browser's anonymous KwaraOne ID (a hash, not the ID itself). */
	residentRef: string;
	provider: string;
	verifiedAt: string;
};

/** What the server knows and shows: no phone number. */
export type Identity = { name: string; area: string; verified: "demo" };

/** How a signed-in person's posts are stored in an author column: "Amina · Tanke". */
export const AUTHOR_SEP = " · ";
export const authorLabel = (who: Identity) => `${who.name}${AUTHOR_SEP}${who.area}`;

/** Splits a stored author. Only the server writes "Name · Area", from a signed-in cookie, so its presence means demo-verified. */
export function parseAuthor(author: string | null | undefined): { name: string; area: string | null; verified: boolean } {
	const text = (author ?? "").trim() || "Resident";
	const at = text.indexOf(AUTHOR_SEP);
	return at > 0 ? { name: text.slice(0, at), area: text.slice(at + AUTHOR_SEP.length), verified: true } : { name: text, area: null, verified: false };
}

export const VERIFIED_LABEL = "phone verified (demo)";

/** Artisan reviews have one text column, so a signed-in reviewer is kept as a last line: "— Amina · Tanke". */
const SIGNATURE = /\n— ([^\n]{2,80})$/;
export function signReview(text: string | undefined, who: Identity): string {
	const sign = `\n— ${authorLabel(who)}`;
	return `${(text ?? "").trim().slice(0, 300 - sign.length)}${sign}`;
}
export function splitReview(review: string | null | undefined): { text: string | null; author: ReturnType<typeof parseAuthor> | null } {
	const m = SIGNATURE.exec(review ?? "");
	if (!m) return { text: review ?? null, author: null };
	return { text: review!.slice(0, m.index).trim() || null, author: parseAuthor(m[1]) };
}
