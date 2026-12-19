// Offline checks for the Git index. --history also checks fetched refs, without
// printing addresses, request codes, credentials or matching lines.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
const sensitivePath = /(^|\/)(?:\.env(?:\..*)?|\.dev\.vars[^/]*|\.wrangler|\.temp|\.claude|\.local-audit|\.codex-attachments|test-results|playwright-report|\.playwright-(?:mcp|cli)|voice-benchmark|[^/]+\.(?:pem|key|p12|m4a|wav|mp3|flac|log))(?:\/|$)/i;
const booking = /\bRQ-\d{4,6}\b/i;
const phone = /(?:^|\D)(?:0|\+?234)[ -]?[789][01](?:[ -]?\d){8}(?!\d)/;
const localHome = /\/(?:Users|home)\/[^/\s]+\//;
const reviewText = text => booking.test(text) || phone.test(text) || localHome.test(text);
const isPrivate = path => path !== ".env.example" && sensitivePath.test(path);
let issues = 0;
function check(label, count) {
	console.log(count ? "REVIEW" : "PASS", label, count);
	if (count) issues++;
}

const files = git("ls-files", "-z").split("\0").filter(Boolean);
check("Local-only files in the index", files.filter(isPrivate).length);
const docs = files.filter(path => path.endsWith(".md")).map(path => git("show", ":" + path));
check("Markdown files with request codes, phone-like numbers or local home paths", docs.filter(reviewText).length);

// Neither command arguments nor output may contain a secret. Read config as data.
const values = new Set();
for (const path of [".env.local", ".dev.vars"]) {
	if (!existsSync(path)) continue;
	for (const [key, value] of Object.entries(parseEnv(readFileSync(path, "utf8")))) {
		if (/SERVICE_ROLE|API_KEY|SECRET|PASSCODE|PASSWORD|TOKEN/i.test(key) && value.length >= 4) values.add(value);
	}
}
if (values.size) {
	const patterns = [...values].filter(value => !/[\r\n]/.test(value));
	check("Multiline values requiring separate review", values.size - patterns.length);
	if (patterns.length) {
		const scan = spawnSync("git", ["grep", "--cached", "-qF", "-f", "-"], {
			input: patterns.join("\n") + "\n",
			stdio: ["pipe", "ignore", "ignore"],
		});
		if (scan.status !== 1 && scan.status !== 0) throw new Error("Unable to scan the Git index");
		check("Configured server credentials found in the index", Number(scan.status === 0));
	}
} else {
	console.log("SKIP No local server credentials for exact comparison");
}

if (process.argv.includes("--history")) {
	const refs = ["HEAD", "--remotes=origin", "--tags"];
	check("Shallow repository", Number(git("rev-parse", "--is-shallow-repository").trim() === "true"));
	check("Missing fetched origin refs", Number(!git("for-each-ref", "--count=1", "refs/remotes/origin").trim()));
	const metadata = git("log", "--format=%ae%x00%ce", ...refs).trim().split("\n");
	const masked = /@(?:users\.)?noreply\.github\.com$/i;
	check("Commits with a non-masked author or committer address", metadata.filter(row => row.split("\0").some(email => !masked.test(email))).length);
	const paths = git("log", "--format=", "--name-only", "-z", "--full-history", "-m", ...refs).split("\0");
	check("Local-only paths in history", new Set(paths.filter(isPrivate)).size);
	check("Commit messages with publication flags", git("log", "--format=%B%x00", ...refs).split("\0").filter(reviewText).length);
	check("Booking screenshots in history", new Set(paths.filter(path => /^docs\/screenshots\/design-pass\/(before|after)-request\.png$/.test(path))).size);
	const docVersions = new Set(git("rev-list", "--objects", ...refs, "--", "*.md").split("\n")
		.filter(line => line.endsWith(".md")).map(line => line.split(" ")[0]));
	let risky = 0;
	for (const hash of docVersions) {
		const text = git("cat-file", "blob", hash);
		if (reviewText(text)) risky++;
	}
	check("Markdown versions containing publication flags", risky);
}
console.log("Also check secret scanner results, images, public demo records and GitHub activity.");
if (issues) process.exitCode = 1;
