import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
	...nextVitals,
	...nextTs,
	globalIgnores([".local-audit/**", ".claude/**", ".next/**", ".open-next/**", ".wrangler/**", "workers/*/.wrangler/**", "out/**", "build/**", "next-env.d.ts", "cloudflare-env.d.ts"]),
]);

export default eslintConfig;
