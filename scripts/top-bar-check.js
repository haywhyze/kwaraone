// Open the local app in Playwright CLI, then run
// playwright-cli run-code --filename=scripts/top-bar-check.js
// eslint-disable-next-line @typescript-eslint/no-unused-expressions -- Playwright CLI evaluates this file as a callback.
async (page) => {
	const url = new URL(page.url());
	if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw Error("Open the local app first.");
	const context = await page.context().browser().newContext();
	try {
		const chat = await context.newPage();
		await chat.route("**/api/**", (route) =>
			route.fulfill({ json: route.request().url().endsWith("/api/voice") ? { enabled: true } : [] }),
		);
		for (const provider of [false, true]) {
			// Only the display flag is needed. No provider session or live account.
			if (provider) await context.addCookies([{ name: "k1_mgr", value: "artisan", url: url.origin }]);
			await chat.goto(url.origin);
			await chat.getByText("Speak Yorùbá").waitFor();
			await chat.evaluate(() => document.fonts.ready);
			const expected = provider ? ["Map", "Tracker", "Manage"] : ["Map", "Tracker"];
			const nav = chat.getByRole("navigation", { name: "Main" });
			const labels = await nav.getByRole("link").allTextContents();
			if (labels.join() !== expected.join()) throw Error("Unexpected navigation: " + labels.join());
			for (const width of [320, 360, 390, 424, 640, 1024]) {
				await chat.setViewportSize({ width, height: 800 });
				for (const zoom of [100, 200]) {
					const fits = await nav.evaluate((el, zoom) => {
						document.documentElement.style.fontSize = zoom + "%";
						const links = [...el.querySelectorAll("a")].map((a) => a.getBoundingClientRect());
						const home = el.closest("header").querySelector("a").getBoundingClientRect();
						return el.scrollWidth <= el.clientWidth && (zoom > 100 || home.bottom > links[0].top)
							&& links.every((r) => r.left >= 0 && r.right <= innerWidth && r.top === links[0].top
								&& r.width >= 44 && r.height >= 44);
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
