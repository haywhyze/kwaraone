// Lets plain `node` run scripts that import app modules: resolves the "@/..." alias and
// extensionless relative imports to the .ts files under src/. Used by scripts/places-test.ts.
import { register } from "node:module";

const hook = `
const root = ${JSON.stringify(new URL("../src/", import.meta.url).href)};
export async function resolve(specifier, context, next) {
	if (specifier.startsWith("@/")) return next(root + specifier.slice(2) + ".ts", context);
	return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hook)}`);
