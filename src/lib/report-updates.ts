import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { PHOTO_BYTES, VIDEO_BYTES, validStage, type ReportEvent } from "@/lib/report-lifecycle";

type Actor = { office: string } | { session: string; code: string };
const fail = (error: string, status = 400) => Response.json({ error }, { status });

/** Never return the session, raw filing, or other reporters' details to a client. */
async function filingFor(reportId: string, session: string) {
	const { data, error } = await createSupabaseAdminClient().from("report_private")
		.select("evidence_added").eq("report_id", reportId).eq("reporter_session", session)
		.order("created_at", { ascending: false }).order("id").limit(1).maybeSingle();
	if (error) throw error;
	return data;
}

async function followState(code: string, session: string | null) {
	const { data, error } = await createSupabaseAdminClient().rpc("report_follow_state", { p_code: code, p_session: session });
	// During a code-first rollout the public timeline remains readable.
	if (error?.code === "PGRST202") return null;
	if (error) throw error;
	return data as { follower_count: number; following: boolean; can_attach: boolean };
}

/** The assistant and the report page must offer exactly the same controls. */
export async function reportActions(id: string, code: string, session: string | null, fixed: boolean) {
	const [filing, follow] = await Promise.all([session ? filingFor(id, session) : null, followState(code, session)]);
	return {
		followerCount: follow?.follower_count ?? null,
		following: follow?.following ?? false,
		followButton: !follow || follow.following || fixed ? null : filing ? "Follow updates" : "Me too, follow this",
		canAttach: !fixed && (filing ? !filing.evidence_added : !!follow?.can_attach),
		canDispute: !!filing && fixed,
	};
}

// Check the container as well as the declared MIME. Ignore the supplied file name.
async function extension(file: File) {
	const head = new Uint8Array(await file.slice(0, 32).arrayBuffer());
	const matches = (...bytes: number[]) => bytes.every((byte, i) => head[i] === byte);
	if (file.type === "image/jpeg" && matches(255, 216, 255)) return "jpg";
	const header = String.fromCharCode(...head);
	if (file.type === "video/mp4" && header.slice(4, 8) === "ftyp") return "mp4";
	if (file.type === "video/webm" && matches(26, 69, 223, 163) && header.includes("webm")) return "webm";
	return null;
}

/** Bound multipart overhead too, before parsing a potentially large request. */
async function readForm(request: Request) {
	const limit = VIDEO_BYTES + 16_384;
	const type = request.headers.get("content-type");
	if (!type?.startsWith("multipart/form-data") || !request.body) return fail("Expected a form.");
	const tooBig = () => fail("That upload is too large.", 413);
	if (Number(request.headers.get("content-length")) > limit) return tooBig();
	const reader = request.body.getReader();
	const chunks: Uint8Array<ArrayBuffer>[] = [];
	let size = 0;
	for (;;) {
		const { value, done } = await reader.read();
		if (done) break;
		size += value.length;
		if (size > limit) {
			await reader.cancel();
			return tooBig();
		}
		chunks.push(value);
	}
	return new Response(new Blob(chunks), { headers: { "Content-Type": type } }).formData().catch(() => fail("Invalid form."));
}

/** Check the actor before writing storage. The RPC repeats the checks under a row lock. */
export async function submitReportUpdate(request: Request, actor: Actor) {
	try {
		const form = await readForm(request);
		if (form instanceof Response) return form;
		const code = "office" in actor ? String(form.get("code") ?? "").toUpperCase() : actor.code;
		const action = form.get("action");
		const note = form.get("note") ?? "";
		const media = form.get("media");
		const fixedAt = form.get("fixed_at");
		const stage = form.get("stage");
		const expectedAt = form.get("updated_at");
		if (!/^KW-\d{4,6}$/.test(code) || typeof action !== "string" || typeof note !== "string" || note.length > 500)
			return fail("Check the report code, action and note.");
		if (form.getAll("media").length > 1 || (media !== null && (!(media instanceof File) || !media.size)))
			return fail("Choose one photo or video.");
		if (media && media.size > (media.type === "image/jpeg" ? PHOTO_BYTES : VIDEO_BYTES))
			return fail("That file is too large.", 413);
		const ext = media && await extension(media);
		if (media && !ext) return fail("Choose a JPEG photo or a WebM or MP4 video.", 415);

		const db = createSupabaseAdminClient();
		const { data: report, error } = await db.from("reports").select("id, office, status, fixed_at, updated_at").eq("code", code).maybeSingle();
		if (error) throw error;
		if (!report) return fail("No report with that code.", 404);
		let followerUpload = false;
		if ("office" in actor) {
			if (report.office !== actor.office) return fail("This is not your office’s report.", 403);
			if (report.status === "fixed" || !expectedAt || expectedAt !== report.updated_at)
				return fail("This report has changed. Check the latest update.", 409);
			if (action === "in_progress") {
				if (typeof stage !== "string" || !validStage(stage)) return fail("Enter a short progress update.");
			} else if (action !== "fixed" || stage !== null) return fail("Unknown action.");
		} else {
			const filing = await filingFor(report.id, actor.session);
			if (!filing) {
				if (action !== "attach") return fail("Use the browser you reported from.", 403);
				const state = await followState(code, actor.session);
				if (!state?.following) return fail("Follow this report first.", 403);
				if (!state.can_attach) return fail("You already added evidence.", 409);
				followerUpload = true;
			}
			if (!media) return fail("Add a photo or video.");
			if (action === "dispute") {
				if (!note.trim()) return fail("Explain what is still wrong.");
				if (report.status !== "fixed" || !fixedAt || fixedAt !== report.fixed_at)
					return fail("This fix is no longer current.", 409);
			} else if (action === "attach") {
				if (report.status === "fixed" || filing?.evidence_added) return fail("Cannot attach evidence to this filing.", 409);
			} else return fail("Unknown action.");
		}

		const bucket = db.storage.from("report-photos");
		const path = media ? `${code}/${crypto.randomUUID()}.${ext}` : null;
		if (path && media) {
			const upload = await bucket.upload(path, media, { contentType: media.type, upsert: false });
			if (upload.error) return fail("Couldn’t upload the file. Please try again.", 502);
		}
		const params = {
			p_code: code, p_action: action, p_note: note.trim() || null,
			p_media_url: path ? bucket.getPublicUrl(path).data.publicUrl : null,
		};
		const result = "office" in actor
			? await db.rpc("officer_act", { ...params, p_office: actor.office, p_stage: stage, p_expected_at: expectedAt })
			: followerUpload
				? await db.rpc("follower_evidence", { p_code: code, p_session: actor.session, p_media_url: params.p_media_url })
				: await db.rpc("resident_evidence", { ...params, p_session: actor.session, p_fixed_at: action === "dispute" ? fixedAt : null });
		if (result.error) {
			// Only remove a file on a definite rejection, never on an ambiguous network failure.
			if (path && (result.status >= 400 && result.status < 500 || /^[A-Z0-9]{5}$/.test(result.error.code))) await bucket.remove([path]);
			if (result.error.code === "42501") return fail("You cannot update this report.", 403);
			if (result.error.code === "P0001" || result.error.code === "P0002") return fail(result.error.message, 409);
			throw result.error;
		}
		return Response.json({ ok: true });
	} catch {
		return fail("That didn’t save. Check the latest update and try again.", 500);
	}
}

// Read across a rolling migration (old events have no stage_label). Only these
// fields may leave the server, even if more columns are added to report_events.
export function publicTimeline(rows: ReportEvent[]) {
	return rows.map(({ id, actor, kind, text, created_at, media_url, stage_label }) => ({
		id, actor, kind, created_at, media_url, stage_label: stage_label ?? null,
		// Keep the handoff in the timeline without publishing a private chat reply.
		text: kind === "replied" ? null : text,
	})).sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id);
}
