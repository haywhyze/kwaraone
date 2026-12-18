import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { requireEnv } from "@/lib/env";

export function createAnthropicClient() {
	return new Anthropic({ apiKey: requireEnv("ANTHROPIC_API_KEY", process.env.ANTHROPIC_API_KEY) });
}
