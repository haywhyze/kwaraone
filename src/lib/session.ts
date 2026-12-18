import "server-only";

import { cookies } from "next/headers";

// Who is asking, without accounts (system design §8).
//   Resident: an anonymous session id in an httpOnly cookie. It is only ever compared on
//   the server and never sent to the browser in a response body.
//   Provider: the provider id, signed with PROVIDER_DEMO_PASSCODE, in an httpOnly cookie.
//   A second, readable cookie (k1_mgr) only tells the header to show the Manage link.

export const RESIDENT_COOKIE = "k1_rs";
export const PROVIDER_COOKIE = "k1_prov";
export const MANAGE_FLAG_COOKIE = "k1_mgr";
export const OFFICER_COOKIE = "k1_off";

const YEAR = 60 * 60 * 24 * 365;
const WEEK = 60 * 60 * 24 * 7;

const secure = process.env.NODE_ENV === "production";

/** The resident's session id, or null if they have none yet. */
export async function getResidentSession(): Promise<string | null> {
	const value = (await cookies()).get(RESIDENT_COOKIE)?.value;
	return value && /^[0-9a-f-]{36}$/.test(value) ? value : null;
}

/** A Set-Cookie header value for a new resident session. */
export function newResidentSessionCookie(): { id: string; header: string } {
	const id = crypto.randomUUID();
	const header = `${RESIDENT_COOKIE}=${id}; Path=/; Max-Age=${YEAR}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
	return { id, header };
}

async function hmac(value: string, purpose: "provider" | "officer" = "provider"): Promise<string | null> {
	const secret = purpose === "provider" ? process.env.PROVIDER_DEMO_PASSCODE : process.env.OFFICER_PASSCODE;
	if (!secret) return null;
	const key = await crypto.subtle.importKey(
		"raw",
		new TextEncoder().encode(`kwaraone-${purpose}:${secret}`),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign"],
	);
	const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
	return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/[+/=]/g, (c) => (c === "+" ? "-" : c === "/" ? "_" : ""));
}

function timingSafeEqual(a: string, b: string): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
	return diff === 0;
}

/** Checks the demo passcode. False when PROVIDER_DEMO_PASSCODE isn't set. */
export function passcodeMatches(passcode: string): boolean {
	const expected = process.env.PROVIDER_DEMO_PASSCODE;
	return Boolean(expected) && timingSafeEqual(passcode, expected!);
}

export async function setProviderCookie(providerId: string, miniapp: string): Promise<void> {
	const sig = await hmac(providerId);
	if (!sig) throw new Error("PROVIDER_DEMO_PASSCODE is not set");
	const store = await cookies();
	store.set(PROVIDER_COOKIE, `${providerId}.${sig}`, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: WEEK });
	store.set(MANAGE_FLAG_COOKIE, miniapp, { httpOnly: false, sameSite: "lax", secure, path: "/", maxAge: WEEK });
}

export async function clearProviderCookie(): Promise<void> {
	const store = await cookies();
	store.delete(PROVIDER_COOKIE);
	store.delete(MANAGE_FLAG_COOKIE);
}

/** The signed-in provider's id, or null. */
export async function getProviderId(): Promise<string | null> {
	const raw = (await cookies()).get(PROVIDER_COOKIE)?.value;
	if (!raw) return null;
	const dot = raw.lastIndexOf(".");
	const id = raw.slice(0, dot);
	const sig = raw.slice(dot + 1);
	if (!/^[0-9a-f-]{36}$/.test(id)) return null;
	const expected = await hmac(id);
	return expected && timingSafeEqual(sig, expected) ? id : null;
}

// ---- Officer (Job 1b): the office name, signed with OFFICER_PASSCODE ----

/** Checks the officer passcode. False when OFFICER_PASSCODE isn't set. */
export function officerPasscodeMatches(passcode: string): boolean {
	const expected = process.env.OFFICER_PASSCODE;
	return Boolean(expected) && timingSafeEqual(passcode, expected!);
}

const b64url = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/[+/=]/g, (c) => (c === "+" ? "-" : c === "/" ? "_" : ""));
const fromB64url = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));

export async function setOfficerCookie(office: string): Promise<void> {
	const value = b64url(office);
	const sig = await hmac(value, "officer");
	if (!sig) throw new Error("OFFICER_PASSCODE is not set");
	(await cookies()).set(OFFICER_COOKIE, `${value}.${sig}`, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: WEEK });
}

export async function clearOfficerCookie(): Promise<void> {
	(await cookies()).delete(OFFICER_COOKIE);
}

/** The signed-in officer's office name, or null. */
export async function getOfficerOffice(): Promise<string | null> {
	const raw = (await cookies()).get(OFFICER_COOKIE)?.value;
	if (!raw) return null;
	const [value, sig] = raw.split(".");
	if (!value || !sig) return null;
	const expected = await hmac(value, "officer");
	if (!expected || !timingSafeEqual(sig, expected)) return null;
	try {
		return fromB64url(value);
	} catch {
		return null;
	}
}
