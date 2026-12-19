// Open the local app in Playwright CLI, then run
// playwright-cli run-code --filename=scripts/top-bar-check.js
// eslint-disable-next-line @typescript-eslint/no-unused-expressions -- Playwright CLI evaluates this file as a callback.
async (page) => {
	const url = new URL(page.url());
	if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw Error("Open the local app first.");
	const context = await page.context().browser().newContext();
	try {
		const chat = await context.newPage();
		await chat.route("**/api/**", (route) => {
			const path = new URL(route.request().url()).pathname;
			if (path === "/api/inbox") return route.fulfill({ json: { items: [], topics: [] } });
			if (path === "/api/chat") return route.fulfill({
				contentType: "application/x-ndjson",
				body: '{"type":"text","text":"Test reply"}\n{"type":"done"}\n',
			});
			return route.fulfill({ json: path === "/api/voice" ? { enabled: true } : [] });
		});
		for (const provider of [false, true]) {
			// Only the display flag is needed. No provider session or live account.
			if (provider) await context.addCookies([{ name: "k1_mgr", value: "artisan", url: url.origin }]);
			await chat.goto(url.origin);
			await chat.evaluate(() => localStorage.clear());
			await chat.reload();
			await chat.getByText("Speak Yorùbá").waitFor();
			// On the welcome screen Map and Tracker are in the bottom tabs.
			const tabs = chat.getByRole("navigation", { name: "Sections" });
			const sections = await tabs.getByRole("link").allTextContents();
			if (sections.join() !== "Chat,Board,Map,Tracker") throw Error("Unexpected tabs: " + sections.join());
			await chat.locator("#message").fill("Tanke to Ipata");
			await chat.locator("#message").press("Enter");
			await chat.getByText("Test reply").waitFor();
			await chat.evaluate(() => document.fonts.ready);
			const expected = provider ? ["Map", "Tracker", "Manage"] : ["Map", "Tracker"];
			const nav = chat.getByRole("navigation", { name: "Main" });
			await nav.getByRole("link", { name: "Sign in" }).waitFor();
			const labels = await nav.locator('a:not([href="/signin"])').allTextContents();
			if (labels.join() !== expected.join()) throw Error("Unexpected navigation: " + labels.join());
			for (const width of [320, 360, 390, 424, 640, 1024]) {
				await chat.setViewportSize({ width, height: 800 });
				for (const zoom of [100, 200]) {
					const fits = await nav.evaluate((el, zoom) => {
						document.documentElement.style.fontSize = zoom + "%";
						// The account avatar is shorter than the text links. The header wraps
						// at larger font sizes, so check hit targets rather than identical tops.
						const home = el.closest("header").querySelector("a");
						const controls = [home, ...el.querySelectorAll("a, button")].filter(a => a.getClientRects().length);
						const rects = controls.map(a => a.getBoundingClientRect());
						return el.scrollWidth <= el.clientWidth && rects.every((r, i) =>
							r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight &&
							r.width >= 44 && r.height >= 44 &&
							controls[i].contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) &&
							rects.slice(i + 1).every(b => b.left >= r.right || b.right <= r.left || b.top >= r.bottom || b.bottom <= r.top));
					}, zoom);
					if (!fits) throw Error("Header failed at " + width + "px, " + zoom + "%, provider=" + provider);
				}
			}
		}
		return "Resident and provider links fit at six widths, with normal and doubled text";
	} finally {
		await context.close();
	}
}
