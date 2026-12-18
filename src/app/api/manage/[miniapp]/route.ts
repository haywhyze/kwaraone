import { z } from "zod";
import { allowedActions, findTransition, getMiniApp } from "@/lib/miniapps";
import { MiniAppError, getOwnedRequest, getProvider, listOfferings, listRequestsForProvider, moveRequest, providerRatings, saveOffering } from "@/lib/miniapp/server";
import { getProviderId } from "@/lib/session";

export const dynamic = "force-dynamic";

async function signedIn(miniapp: string) {
	const app = getMiniApp(miniapp);
	if (!app) return { error: Response.json({ error: "No such mini app." }, { status: 404 }) };
	const providerId = await getProviderId();
	const provider = providerId ? await getProvider(providerId) : null;
	if (!provider) return { error: Response.json({ error: "Please sign in." }, { status: 401 }) };
	if (provider.miniapp !== app.id) return { error: Response.json({ error: `You manage ${provider.miniapp}.`, miniapp: provider.miniapp }, { status: 403 }) };
	return { app, provider };
}

/** The provider console's data: the mini app's config, their requests and offerings. */
export async function GET(_request: Request, { params }: { params: Promise<{ miniapp: string }> }) {
	const s = await signedIn((await params).miniapp);
	if ("error" in s) return s.error;
	const { app, provider } = s;
	const [requests, offerings, ratings] = await Promise.all([listRequestsForProvider(provider.id), listOfferings({ providerId: provider.id }), providerRatings([provider.id])]);
	return Response.json({
		provider: { id: provider.id, name: provider.name, area: provider.area, is_sample: provider.is_sample, rating: ratings.get(provider.id) },
		app: { id: app.id, title: app.title, providerNoun: app.providerNoun, requestNoun: app.requestNoun, states: app.states, finalStates: app.finalStates, console: app.console, offeringFields: app.offeringFields ?? [] },
		requests: requests.map((r) => ({
			...r,
			actions: allowedActions(app, r.status, "provider")
				.filter((t) => app.console.actions.includes(t.action))
				.map((t) => ({ action: t.action, label: t.label, needs: t.needs ?? null })),
		})),
		offerings,
	});
}

const Act = z.object({
	kind: z.literal("act"),
	code: z.string().regex(/^RQ-\d{4,6}$/i),
	action: z.string(),
	note: z.string().max(500).optional(),
	amount: z.coerce.number().positive().max(100_000_000).optional(),
	scheduled_at: z.string().refine((s) => !Number.isNaN(Date.parse(s))).optional(),
});
const Offering = z.object({
	kind: z.literal("offering"),
	id: z.uuid().optional(),
	title: z.string().trim().min(1).max(120),
	price_min: z.coerce.number().nonnegative().nullable().optional(),
	price_max: z.coerce.number().nonnegative().nullable().optional(),
	unit: z.string().trim().max(40).nullable().optional(),
	attributes: z.record(z.string(), z.string().max(300)).optional(),
});

/** A console button: move a request, or add/edit an offering. */
export async function POST(request: Request, { params }: { params: Promise<{ miniapp: string }> }) {
	const s = await signedIn((await params).miniapp);
	if ("error" in s) return s.error;
	const { app, provider } = s;
	const parsed = z.discriminatedUnion("kind", [Act, Offering]).safeParse(await request.json().catch(() => null));
	if (!parsed.success) return Response.json({ error: "Invalid request." }, { status: 400 });

	try {
		if (parsed.data.kind === "offering") {
			const { id, kind: _kind, ...fields } = parsed.data;
			void _kind;
			return Response.json({ ok: true, offering: await saveOffering(provider.id, fields, id) });
		}
		const input = parsed.data;
		const row = await getOwnedRequest(input.code, { providerId: provider.id });
		if (!row) return Response.json({ error: "Not your request." }, { status: 404 });
		const t = findTransition(app, row.status, input.action, "provider");
		if (!t) return Response.json({ error: `Can't ${input.action} while ${row.status}.` }, { status: 409 });
		if (t.needs === "amount" && !input.amount) return Response.json({ error: "Enter an amount." }, { status: 400 });
		if (t.needs === "scheduled_at" && !input.scheduled_at) return Response.json({ error: "Pick a time." }, { status: 400 });
		const moved = await moveRequest({ code: row.code, to: t.to, action: t.action, actor: "provider", as: "provider", note: input.note, amount: input.amount, scheduledAt: input.scheduled_at });
		return Response.json({ ok: true, request: moved });
	} catch (err) {
		if (err instanceof MiniAppError) return Response.json({ error: err.message }, { status: 409 });
		console.error("manage action failed", err);
		return Response.json({ error: "Something went wrong." }, { status: 500 });
	}
}
