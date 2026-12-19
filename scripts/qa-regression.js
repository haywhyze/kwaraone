// Run against a local build with playwright-cli run-code --filename=scripts/qa-regression.js.
// All officer and reporting endpoints use local fixtures.
// eslint-disable-next-line @typescript-eslint/no-unused-expressions -- Playwright CLI callback.
async (page) => {
	const { hostname, origin } = new URL(page.url());
	if (!["localhost", "127.0.0.1"].includes(hostname)) throw Error("Use a local build.");
	const original = page.viewportSize();
	let reads = 0, signedIn = true, rejectLogout = true;
	const api = route => {
		const path = new URL(route.request().url()).pathname;
		const send = (json, status = 200) => route.fulfill({ json, status });
		if (path === "/api/officer/login") {
			if (route.request().method() === "DELETE") {
				if (rejectLogout) return original.width < 500 ? route.abort("internetdisconnected") : send({}, 503);
				signedIn = false;
				return send({ ok: true });
			}
			return send({ offices: ["Demo"], ready: true });
		}
		if (path === "/api/officer") {
			reads++;
			return signedIn ? send({ office: "Demo", reports: [], minutes: 2 }) : send({}, 401);
		}
		if (path === "/api/inbox") return send({ items: [], topics: [] });
		if (path === "/api/board/queue") return send({ posts: [] });
		if (path === "/api/demand") return send({ checkedAt: "2026-12-18T23:30:00Z", days: 30, jobs: [], total: 0 });
		if (path === "/api/tracker") return send({
			from: "2026-11-21", to: "2026-12-19", sampleCount: 8,
			lgas: [{ lga: "Ilorin West", total: 22, fixed: 13, open: 9, weekly: [4,4,6,8], topCategories: [],
				medianDaysOpen: 4.6, sampleCount: 8, thisWeek: { filed: 8, stillOpen: 4, fixed: 6 } }],
		});
		if (path === "/api/tracker/summary") return send({ summary: "Four of eight fixed.", rows: 8, sample: 8 });
		return send([]);
	};
	const visible = text => page.getByText(text, { exact: true }).first().waitFor({ timeout: 6000 });
	const goto = path => page.goto(origin + path, { waitUntil: "domcontentloaded" });
	await goto("/manage");
	if (new URL(page.url()).pathname !== "/manage/login" || await page.locator("select").count()) throw Error("Provider directory visible before sign-in");
	const directory = await page.request.get(origin + "/api/manage/login");
	if (directory.status() !== 405) throw Error("Public provider list endpoint");
	await page.route("**/api/**", api);
	try {
		await goto("/officer");
		await page.getByText("Sign out", { exact: true }).click({timeout:6000});
		await visible("Retry sign-out");
		const before = reads;
		await page.reload();
		await visible("Retry sign-out");
		if (before !== reads) throw Error("Desk reopened after reload");
		rejectLogout = false;
		if (original.width === 320) await page.getByText("Retry sign-out").click();
		else await page.evaluate(() => window.dispatchEvent(new Event("online")));
		await visible("Officer sign-in");
		await page.waitForTimeout(10500);
		if (reads !== before) throw Error("Unexpected protected request while signed out");
		await goto("/tracker");
		await visible("8 new reports · 4 fixed · 4 still open");
		await visible("6 fixed in total, including older reports");
		await goto("/demand");
		await visible("KwaraOne request log · Checked 19 Dec 2026");
		for (const [trip, price, count] of [
			["5fe67624fa81-29s.7s", "₦550 to ₦650", 3],
			["0f5a64c6692a-j23.0.cab.x", "₦1,600 to ₦1,850", 5],
		]) {
			await goto("/map?trip=" + trip);
			await visible(price);
			const check = async () => {
				await page.waitForFunction(n => {
					const labels = [...document.querySelectorAll(".leaflet-tooltip")].filter(el => /^\d+$/.test(el.textContent));
					return labels.length === n && labels.every(el => {
						const r = el.getBoundingClientRect();
						return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.matches("path.leaflet-interactive");
					});
				}, count, {timeout:4000});
			};
			await check();
			await page.getByText("Zoom in", {exact:true}).first().click();
			await page.getByText("Full trip", {exact:true}).click();
			await check();
			const box = await page.locator(".leaflet-tooltip").filter({hasText: String(count)}).last().boundingBox();
			if (!box) throw Error("Missing arrival marker");
			await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
			await page.locator(".leaflet-popup").filter({hasText:"Arrive"}).waitFor({timeout:3000});
		}
	} finally {
		await page.unroute("**/api/**", api);
		if (original) await page.setViewportSize(original);
	}
}
