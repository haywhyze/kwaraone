// Read a required environment variable at call time (not import time),
// so builds and pages that don't touch a service still work without it.
export function requireEnv(name: string, value: string | undefined): string {
	if (!value) {
		throw new Error(`Missing environment variable ${name}. See .env.example.`);
	}
	return value;
}
