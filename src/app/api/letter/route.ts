import { z } from "zod";
import { LETTER_MEDIA_TYPES, explainLetter } from "@/lib/letter";

export const dynamic = "force-dynamic";

// POST { image: <base64, no data: prefix>, mediaType } -> { text }.
// The photo is passed to the model and dropped: it is not written to Supabase, storage or logs.
const MAX_BASE64 = 1_400_000; // a 1 MB photo is about 1.37 million base64 characters

const LetterRequest = z.object({
	// Only the start is pattern-checked: a regex over a megabyte of text costs too much CPU on Workers.
	image: z.string().min(100).max(MAX_BASE64).refine((v) => /^[A-Za-z0-9+/]{64}/.test(v), "not base64"),
	mediaType: z.enum(LETTER_MEDIA_TYPES),
});

export async function POST(request: Request) {
	const length = Number(request.headers.get("content-length") ?? 0);
	if (length > MAX_BASE64 + 2000) return Response.json({ error: "That photo is too big. Send one under 1 MB." }, { status: 413 });

	const parsed = LetterRequest.safeParse(await request.json().catch(() => null));
	if (!parsed.success) return Response.json({ error: "Send one photo of the letter (JPEG, PNG or WebP, under 1 MB)." }, { status: 400 });

	const result = await explainLetter({ data: parsed.data.image, mediaType: parsed.data.mediaType }, request.signal);
	if (!result.ok) return Response.json({ error: result.message }, { status: result.status, headers: { "Cache-Control": "no-store" } });
	return Response.json({ text: result.text }, { headers: { "Cache-Control": "no-store" } });
}
