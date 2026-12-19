import type { PhoneAuthProvider } from "@/lib/auth/types";

// DEMO ONLY. No SMS is sent and the phone number is not checked against anything: the code is made
// up in the browser and handed back to be shown on screen as "Demo code". Nothing here calls the server.
// A real provider would POST the number to an SMS OTP service in requestCode and check the code server-side in verifyCode.
const pending = new Map<string, string>();

export const demoProvider: PhoneAuthProvider = {
	id: "demo",
	demo: true,
	async requestCode(phone) {
		const code = String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000).padStart(6, "0");
		pending.set(phone, code);
		return { demoCode: code };
	},
	async verifyCode(phone, code) {
		const ok = pending.get(phone) === code.trim();
		if (ok) pending.delete(phone);
		return ok;
	},
};
