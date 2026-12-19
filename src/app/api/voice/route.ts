import { getCloudflareContext } from "@opennextjs/cloudflare";
import { z } from "zod";
import { getResidentSession } from "@/lib/session";
import { speak, transcribe, verifySpeech, voiceKey } from "@/lib/voice-server";
import { MAX_WAV_BYTES, validVoiceWav } from "@/lib/yoruba";

const ticket = z.object({
	text: z.string().min(1).max(500),
	expires: z.number().int(),
	signature: z.string().regex(/^[\w-]{43}$/),
});
const json = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

// Bound the actual stream as well as Content-Length, which can be absent.
async function read(request: Request, limit: number) {
	if (!request.body || Number(request.headers.get("content-length")) > limit) return null;
	const bytes = new Uint8Array(limit);
	const reader = request.body.getReader();
	let offset = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) return bytes.subarray(0, offset);
		if (offset + value.length > limit) {
			await reader.cancel();
			return null;
		}
		bytes.set(value, offset);
		offset += value.length;
	}
}

export function GET() {
	return json({ enabled: !!voiceKey() });
}

export async function POST(request: Request) {
	const site = request.headers.get("sec-fetch-site");
	if (site && site !== "same-origin") return json({ error: "Use KwaraOne directly." }, 403);
	const type = request.headers.get("content-type")?.split(";")[0];
	if (type !== "audio/wav" && type !== "application/json") return json({ error: "Invalid format." }, 415);
	if (!voiceKey()) return json({ error: "Voice is offline. You can still type." }, 503);

	try {
		// Native Workers binding. A standalone Next.js development server runs in Node.
		if ("WebSocketPair" in globalThis) {
			const { env } = getCloudflareContext();
			const { success } = await env.VOICE_LIMIT.limit({ key: request.headers.get("cf-connecting-ip") ?? "local" });
			if (!success) return json({ error: "Voice is busy. Try again in a minute." }, 429);
		}
		const data = await read(request, type === "audio/wav" ? MAX_WAV_BYTES : 4096);
		if (!data) return json({ error: "Try a shorter message." }, 413);
		if (type === "audio/wav") {
			if (!validVoiceWav(data)) return json({ error: "Record at least half a second of speech." }, 400);
			const transcript = await transcribe(data, request.signal);
			return transcript ? json({ transcript }) : json({ error: "I couldn't hear that. Try again or type." }, 422);
		}
		const session = await getResidentSession();
		const parsed = ticket.safeParse(JSON.parse(new TextDecoder().decode(data)));
		if (!session || !parsed.success || !await verifySpeech(session, parsed.data)) {
			return json({ error: "This audio has expired." }, 403);
		}
		return await speak(parsed.data.text, request.signal);
	} catch (err) {
		if (err instanceof SyntaxError && type === "application/json") return json({ error: "Invalid request." }, 400);
		return json({ error: "Voice unavailable. Try again or use text." }, 502);
	}
}
