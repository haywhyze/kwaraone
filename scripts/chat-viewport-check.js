// With the local app open in a fresh Playwright CLI session, run
// playwright-cli run-code --filename=scripts/chat-viewport-check.js
// All replies are fixtures. A real phone is still needed to check its keyboard.
// eslint-disable-next-line @typescript-eslint/no-unused-expressions -- Playwright CLI evaluates this file as a callback.
async (page) => {
	const url = new URL(page.url());
	if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw Error("Open the local app first.");
	const original = page.viewportSize();
	let reply = "Take a keke to Ipata. ".repeat(120);
	const mock = (route) => {
		const path = new URL(route.request().url()).pathname;
		if (path === "/api/inbox") return route.fulfill({ json: { items: [], topics: [] } });
		if (path === "/api/chat") {
			const body = JSON.stringify({ type: "text", text: reply }) + '\n{"type":"done"}\n';
			return route.fulfill({ contentType: "application/x-ndjson", body });
		}
		return route.fulfill({ json: path === "/api/voice" ? { enabled: true } : [] });
	};
	const check = async (label) => {
		await page.waitForFunction(() => {
			const view = window.visualViewport;
			const header = document.querySelector("header");
			const form = document.querySelector("form");
			const list = document.querySelector("main");
			return Math.abs(header.getBoundingClientRect().top - view.offsetTop) < 1
				&& Math.abs(form.getBoundingClientRect().bottom - view.offsetTop - view.height) < 1
				&& Math.abs(list.scrollHeight - list.clientHeight - list.scrollTop) <= 1;
		}, null, { timeout: 3000 }).catch(() => { throw Error("Misaligned chat during " + label); });
	};
	await page.route("**/api/**", mock);
	try {
		await page.setViewportSize({ width: 360, height: 800 });
		await page.goto(url.origin);
		await page.getByText("Speak Yorùbá").waitFor();
		await page.locator("#message").fill("Tanke to Ipata");
		await page.locator("#message").press("Enter");
		await page.getByText(/Take a keke to Ipata/).waitFor();
		await check("long reply");

		// A keyboard can shrink and pan only the visible part of a page.
		for (const [height, offsetTop] of [[440, 160], [800, 0]]) {
			await page.evaluate(({ height, offsetTop }) => {
				const view = window.visualViewport;
				Object.defineProperty(view, "height", { configurable: true, value: height });
				Object.defineProperty(view, "offsetTop", { configurable: true, value: offsetTop });
				view.dispatchEvent(new Event("resize"));
				view.dispatchEvent(new Event("scroll"));
			}, { height, offsetTop });
			await check("keyboard height " + height);
		}
		await page.evaluate(() => {
			delete window.visualViewport.height;
			delete window.visualViewport.offsetTop;
			document.body.style.minHeight = (innerHeight + 176) + "px";
			window.scrollTo(0, 176);
		});
		await check("retained document offset");
		await page.evaluate(() => { document.body.style.minHeight = ""; });
		await page.setViewportSize({ width: 740, height: 360 });
		await check("landscape");
		await page.setViewportSize({ width: 360, height: 800 });
		await check("portrait");
		reply = [
			"Tanke → Ipata", "1. Take a keke to Post Office.", "2. Take another keke to Ipata.",
			"Total fare ₦550 to ₦650 · about 28 min.", "/map?trip=8a2c37f2d18f-29s.8s",
			"Source: sample fares and times, written 2026-12-19.", "Roads © OpenStreetMap contributors, 2026-12-19.",
			"Confirm fares locally.", "Daytime plan. Keke and okada are restricted from 9 pm to 6 am in Kwara.",
			"Did I get this right?",
		].join("\n");
		await page.locator("#message").fill("Tanke to Ipata");
		await page.locator("#message").press("Enter");
		const summary = page.locator("main ol[aria-live] summary");
		await summary.waitFor();
		const notes = page.getByText(/Roads © OpenStreetMap/);
		if (await notes.isVisible() || !await page.getByText("Did I get this right?").isVisible() ||
			!await summary.evaluate(el => {
				const range = document.createRange();
				range.selectNodeContents(el);
				return range.getClientRects().length === 1;
			})) {
			throw Error("Trip notes should occupy one line with feedback outside");
		}
		await summary.click();
		await notes.waitFor();
		await summary.click();
		await notes.waitFor({ state: "hidden" });
		return "Chat bounds and latest message passed";
	} finally {
		if (original) await page.setViewportSize(original);
		await page.goto("about:blank");
		await page.unroute("**/api/**", mock);
	}
}
