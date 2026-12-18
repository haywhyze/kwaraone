// Calls the app's follow-ups route once a minute (Cron Trigger "* * * * *").
// The route checks the x-cron-secret header against its own CRON_SECRET.

type Env = { APP_URL: string; CRON_SECRET?: string };
type Ctx = { waitUntil(promise: Promise<unknown>): void };

async function run(env: Env): Promise<string> {
	if (!env.CRON_SECRET) return "CRON_SECRET is not set on app-cron";
	const res = await fetch(`${env.APP_URL}/api/followups/run`, { method: "POST", headers: { "x-cron-secret": env.CRON_SECRET } });
	return `${res.status} ${await res.text()}`;
}

const worker = {
	async scheduled(_controller: unknown, env: Env, ctx: Ctx) {
		ctx.waitUntil(run(env).then((result) => console.log("followups:", result)));
	},
};

export default worker;
