import "server-only";

import { cookies } from "next/headers";
import { getResidentSession } from "@/lib/session";
import type { Identity } from "@/lib/auth/types";

// Server side of the demo identity: a signed httpOnly cookie holding the display name and home area,
// bound to this browser's anonymous resident session. No phone number ever reaches the server, and
// nothing is stored in a table: posts carry the name and area in their existing author column.
// Signed with the same server secret as the provider cookie (PROVIDER_DEMO_PASSCODE), under its own purpose.

const COOKIE = "k1_who";
const YEAR = 60 * 60 * 24 * 365;
const secure = process.env.NODE_ENV === "production";

async function sign(value: string): Promise<string | null> {
	const secret = process.env.PROVIDER_DEMO_PASSCODE;
	if (!secret) return null;
	const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(`kwaraone-identity:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
	const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
	return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/[+/=]/g, (c) => (c === "+" ? "-" : c === "/" ? "_" : ""));
}
const toBase64Url = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text))).replace(/[+/=]/g, (c) => (c === "+" ? "-" : c === "/" ? "_" : ""));
const fromBase64Url = (text: string) => new TextDecoder().decode(Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));
const sameText = (a: string, b: string) => a.length === b.length && [...a].reduce((diff, ch, i) => diff | (ch.charCodeAt(0) ^ b.charCodeAt(i)), 0) === 0;

/** A short reference to the anonymous resident ID, safe to keep in localStorage. */
export async function residentRef(session: string): Promise<string> {
	const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`kwaraone-ref:${session}`));
	return [...new Uint8Array(hash)].slice(0, 6).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** A Set-Cookie header for a signed-in resident, or null when the signing secret isn't set. */
export async function identityCookie(who: { name: string; area: string }, session: string): Promise<string | null> {
	// base64url, so the value reads back exactly as signed (cookie readers decode percent-escapes).
	const value = toBase64Url(JSON.stringify({ n: who.name, a: who.area, s: session }));
	const sig = await sign(value);
	return sig && `${COOKIE}=${value}.${sig}; Path=/; Max-Age=${YEAR}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}
export const clearIdentityCookie = () => `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;

/** The signed-in resident for this request, or null. The cookie must be signed and belong to this browser's resident session. */
export async function getIdentity(): Promise<Identity | null> {
	const raw = (await cookies()).get(COOKIE)?.value;
	const dot = raw?.lastIndexOf(".") ?? -1;
	if (!raw || dot < 1) return null;
	const value = raw.slice(0, dot);
	const sig = await sign(value);
	if (!sig || !sameText(sig, raw.slice(dot + 1))) return null;
	try {
		const data = JSON.parse(fromBase64Url(value)) as { n?: string; a?: string; s?: string };
		if (!data.n || !data.a || !data.s || data.s !== (await getResidentSession())) return null;
		return { name: data.n, area: data.a, verified: "demo" };
	} catch {
		return null;
	}
}

/** Where a signed-out person is sent to sign in. */
export const signInLink = (origin: string) => `${origin}/signin`;
