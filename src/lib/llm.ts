import "server-only";

import Anthropic from "@anthropic-ai/sdk";

// Providers are chosen by env only; never put a key in code, README or git.
//
// Primary:  LLM_BASE_URL + OPENROUTER_API_KEY set -> that Anthropic-compatible endpoint
//           (e.g. https://openrouter.ai/api), model from MODEL (default anthropic/claude-haiku-5.5).
// Fallback: ANTHROPIC_API_KEY set -> Anthropic directly, model from ANTHROPIC_MODEL
//           (or MODEL when Anthropic is the only provider), default claude-sonnet-5-5.
//
// If the primary runs out of credit, rejects its key or is rate-limited, the chat moves to
// the fallback and skips the primary for a while (see markUnavailable).

export const DEFAULT_MODEL = "claude-sonnet-5-5";
export const DEFAULT_PROXY_MODEL = "anthropic/claude-haiku-5.5";

export type Provider = { name: "proxy" | "anthropic"; client: Anthropic; model: string };

const SKIP_FOR_MS = 10 * 60 * 1000;
let proxySkippedUntil = 0;

export function getProviders(): Provider[] {
	const providers: Provider[] = [];
	const baseURL = process.env.LLM_BASE_URL;
	const proxyKey = process.env.OPENROUTER_API_KEY;
	const anthropicKey = process.env.ANTHROPIC_API_KEY;

	if (baseURL && proxyKey && Date.now() >= proxySkippedUntil) {
		providers.push({
			name: "proxy",
			client: new Anthropic({ baseURL, authToken: proxyKey }),
			model: process.env.MODEL || DEFAULT_PROXY_MODEL,
		});
	}
	if (anthropicKey) {
		const onlyProvider = !(baseURL && proxyKey);
		providers.push({
			name: "anthropic",
			client: new Anthropic({ apiKey: anthropicKey }),
			model: process.env.ANTHROPIC_MODEL || (onlyProvider ? process.env.MODEL : undefined) || DEFAULT_MODEL,
		});
	}
	return providers;
}

/** True for errors where trying the next provider makes sense: out of credit, bad key, rate limit, unreachable. */
export function shouldFallBack(err: unknown): boolean {
	if (err instanceof Anthropic.APIConnectionError) return true;
	if (err instanceof Anthropic.APIError) return [401, 402, 403, 429].includes(err.status ?? 0);
	return false;
}

export function markUnavailable(provider: Provider): void {
	if (provider.name === "proxy") proxySkippedUntil = Date.now() + SKIP_FOR_MS;
}
