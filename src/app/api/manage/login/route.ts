import { z } from "zod";
import { getProvider, listProviders } from "@/lib/miniapp/server";
import { clearProviderCookie, passcodeMatches, setProviderCookie } from "@/lib/session";

export const dynamic = "force-dynamic";

const Login = z.object({ providerId: z.uuid().optional(), passcode: z.string().min(1).max(200) });

export async function POST(request: Request) {
	const parsed = Login.safeParse(await request.json().catch(() => null));
	if (!parsed.success) return Response.json({ error: "Pick a provider and enter the passcode." }, { status: 400 });
	if (!process.env.PROVIDER_DEMO_PASSCODE) return Response.json({ error: "Provider sign-in isn't set up yet." }, { status: 503 });
	if (!passcodeMatches(parsed.data.passcode)) return Response.json({ error: "That passcode isn't right." }, { status: 401 });
	if (!parsed.data.providerId) {
		const providers = await listProviders();
		return Response.json({
			providers: providers.map(({ id, name, miniapp, area, is_sample }) => ({ id, name, miniapp, area, is_sample })),
		}, { headers: { "Cache-Control": "no-store" } });
	}
	const provider = await getProvider(parsed.data.providerId);
	if (!provider) return Response.json({ error: "Provider not found." }, { status: 404 });
	await setProviderCookie(provider.id, provider.miniapp);
	return Response.json({ ok: true, miniapp: provider.miniapp });
}

export async function DELETE() {
	await clearProviderCookie();
	return Response.json({ ok: true });
}
