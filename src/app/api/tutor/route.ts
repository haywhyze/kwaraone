import { z } from "zod";
import { MiniAppError, getProvider } from "@/lib/miniapp/server";
import { getTutorConsole, recordLesson, tutorAct } from "@/lib/miniapp/tutor";
import { getProviderId } from "@/lib/session";

export const dynamic = "force-dynamic";

// The teacher console (/manage/tutor): lessons, students and new bookings for the signed-in
// teacher, and the Held / Missed / Accept / Decline / End buttons.

async function signedInTeacher() {
	const providerId = await getProviderId();
	const provider = providerId ? await getProvider(providerId) : null;
	if (!provider) return { error: Response.json({ error: "Please sign in." }, { status: 401 }) };
	if (provider.miniapp !== "tutor") return { error: Response.json({ error: `You manage ${provider.miniapp}.`, miniapp: provider.miniapp }, { status: 403 }) };
	return { provider };
}

export async function GET() {
	const s = await signedInTeacher();
	if ("error" in s) return s.error;
	const { provider } = s;
	return Response.json(
		{ provider: { id: provider.id, name: provider.name, area: provider.area, is_sample: provider.is_sample }, ...(await getTutorConsole(provider.id)) },
		{ headers: { "Cache-Control": "no-store" } },
	);
}

const code = z.string().regex(/^RQ-\d{4,6}$/i);
const Lesson = z.object({
	kind: z.literal("lesson"),
	code,
	held: z.boolean(),
	date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
	note: z.string().trim().max(500).optional(),
	homework: z.string().trim().max(300).optional(),
});
const Act = z.object({ kind: z.literal("act"), code, action: z.enum(["accept", "decline", "end"]) });

export async function POST(request: Request) {
	const s = await signedInTeacher();
	if ("error" in s) return s.error;
	const parsed = z.discriminatedUnion("kind", [Lesson, Act]).safeParse(await request.json().catch(() => null));
	if (!parsed.success) return Response.json({ error: "Invalid request." }, { status: 400 });
	try {
		if (parsed.data.kind === "lesson") {
			const { code, held, date, note, homework } = parsed.data;
			return Response.json({ ok: true, lesson: await recordLesson({ providerId: s.provider.id, code, held, date, note, homework, actor: "provider" }) });
		}
		const moved = await tutorAct(s.provider.id, parsed.data.code, parsed.data.action);
		return Response.json({ ok: true, status: moved.status });
	} catch (err) {
		if (err instanceof MiniAppError) return Response.json({ error: err.message }, { status: 409 });
		console.error("tutor console action failed", err);
		return Response.json({ error: "Something went wrong." }, { status: 500 });
	}
}
