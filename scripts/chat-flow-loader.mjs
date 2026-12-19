// Loaded only by the isolated chat-flow test process. Keep the real chat
// handler, validation and wire format, with local doubles for the services.
const doubles = new Set(["agent/tools", "agent/prompt", "auth/server", "llm", "fares", "miniapp/chat", "voice-server"]);

export function resolve(id, context, next) {
	if (!id.startsWith("@/lib/")) return next(id, context);
	const name = id.slice(6);
	const file = doubles.has(name) ? "./chat-flow-test.ts" : `../src/lib/${name}.ts`;
	return { url: new URL(file, import.meta.url).href, shortCircuit: true };
}
