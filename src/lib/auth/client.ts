"use client";

import { useSyncExternalStore } from "react";
import { demoProvider } from "@/lib/auth/demo-provider";
import type { PhoneAuthProvider, Profile } from "@/lib/auth/types";

// The one place the app chooses how phones are verified. Swap demoProvider for a real SMS OTP provider here.
export const authProvider: PhoneAuthProvider = demoProvider;

const KEY = "kwaraone.profile.v1";
const listeners = new Set<() => void>();
let cached: { raw: string | null; profile: Profile | null } = { raw: null, profile: null };

function read(): Profile | null {
	const raw = window.localStorage.getItem(KEY);
	if (raw === cached.raw) return cached.profile;
	let profile: Profile | null = null;
	try {
		const p = raw ? (JSON.parse(raw) as Profile) : null;
		profile = p && typeof p.name === "string" && typeof p.area === "string" ? p : null;
	} catch {
		profile = null;
	}
	cached = { raw, profile };
	return profile;
}
function subscribe(fn: () => void) {
	listeners.add(fn);
	window.addEventListener("storage", fn);
	return () => {
		listeners.delete(fn);
		window.removeEventListener("storage", fn);
	};
}
const changed = () => listeners.forEach((fn) => fn());

/** The signed-in profile on this device, or null. */
export function useProfile(): Profile | null {
	return useSyncExternalStore(subscribe, read, () => null);
}
export const currentProfile = (): Profile | null => (typeof window === "undefined" ? null : read());

/** Tells the server the display name and home area (never the phone) and gets back the link to this browser's anonymous ID. */
async function register(name: string, area: string): Promise<{ name: string; area: string; residentRef: string }> {
	const res = await fetch("/api/identity", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, area }) }).catch(() => null);
	const data = (await res?.json().catch(() => null)) as { name?: string; area?: string; residentRef?: string; error?: string } | null;
	if (!res?.ok || !data?.name || !data.area || !data.residentRef) throw new Error(data?.error ?? "Couldn't sign in. Try again.");
	return { name: data.name, area: data.area, residentRef: data.residentRef };
}

/** Called once the provider has verified the code. Saves the profile on this device; the phone stays here. */
export async function signIn(input: { name: string; area: string; phone: string }): Promise<Profile> {
	const saved = await register(input.name, input.area);
	const profile: Profile = { ...saved, phone: input.phone, provider: authProvider.id, verifiedAt: new Date().toISOString() };
	window.localStorage.setItem(KEY, JSON.stringify(profile));
	changed();
	return profile;
}

/** The server's sign-in cookie is gone but the device still has the profile: set it up again. */
export async function resume(): Promise<boolean> {
	const profile = currentProfile();
	if (!profile) return false;
	try {
		await register(profile.name, profile.area);
		return true;
	} catch {
		return false;
	}
}

/** Clears the profile from this device and the sign-in cookie. */
export async function signOut(): Promise<void> {
	window.localStorage.removeItem(KEY);
	changed();
	await fetch("/api/identity", { method: "DELETE" }).catch(() => null);
}

/** Nigerian mobile numbers: 0803 123 4567 or +234 803 123 4567. Checked for shape only. */
export function tidyPhone(raw: string): string | null {
	const digits = raw.replace(/[^\d+]/g, "").replace(/^\+?234/, "0");
	return /^0[789][01]\d{8}$/.test(digits) ? digits : null;
}
