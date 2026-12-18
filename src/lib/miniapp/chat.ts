import "server-only";

import type Anthropic from "@anthropic-ai/sdk";
import { getProvider } from "@/lib/miniapp/server";
import { getMiniAppTools, miniAppPrompt, type ChatRole, type MiniAppContext } from "@/lib/miniapp/tools";
import { getProviderId, getResidentSession, newResidentSessionCookie } from "@/lib/session";

export { isMiniAppTool, runMiniAppTool } from "@/lib/miniapp/tools";

/**
 * Everything the chat route needs for mini apps, in one call: who is asking, their tools,
 * the prompt section, and a Set-Cookie header when a new resident session was made.
 */
export async function getMiniAppChat(requested: ChatRole | undefined): Promise<
	| { ok: true; ctx: MiniAppContext; tools: Anthropic.Tool[]; prompt: string; setCookie?: string }
	| { ok: false; status: number; error: string }
> {
	let residentSession = await getResidentSession();
	let setCookie: string | undefined;
	if (!residentSession) {
		const fresh = newResidentSessionCookie();
		residentSession = fresh.id;
		setCookie = fresh.header;
	}

	if (requested === "provider") {
		const providerId = await getProviderId();
		const provider = providerId ? await getProvider(providerId) : null;
		if (!provider) return { ok: false, status: 401, error: "Please sign in as a provider first." };
		return {
			ok: true,
			ctx: { role: "provider", residentSession, providerId: provider.id },
			tools: getMiniAppTools("provider", provider.miniapp),
			prompt: miniAppPrompt("provider", provider.name, provider.miniapp),
			setCookie,
		};
	}
	return {
		ok: true,
		ctx: { role: "resident", residentSession },
		tools: getMiniAppTools("resident"),
		prompt: miniAppPrompt("resident"),
		setCookie,
	};
}
