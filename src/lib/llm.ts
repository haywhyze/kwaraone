import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { requireEnv } from "@/lib/env";

// Provider is chosen by env only:
// - LLM_BASE_URL set (e.g. https://openrouter.ai/api): baseURL from it, authToken from OPENROUTER_API_KEY.
// - otherwise: Anthropic directly with ANTHROPIC_API_KEY.
// Never put a key in code, README or git.

export const DEFAULT_MODEL = "claude-sonnet-5-5";

export function getModel(): string {
	return process.env.MODEL || DEFAULT_MODEL;
}

export function usesProxy(): boolean {
	return Boolean(process.env.LLM_BASE_URL);
}

export function createLLMClient(): Anthropic {
	const baseURL = process.env.LLM_BASE_URL;
	if (baseURL) {
		return new Anthropic({
			baseURL,
			authToken: requireEnv("OPENROUTER_API_KEY", process.env.OPENROUTER_API_KEY),
		});
	}
	return new Anthropic({ apiKey: requireEnv("ANTHROPIC_API_KEY", process.env.ANTHROPIC_API_KEY) });
}
