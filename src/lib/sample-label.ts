// The fixed line a lookup tool hands the agent to repeat word for word with every figure, so the
// sample label, source and date never drift. Shared by fares, prices and harvest listings.

export type Sourced = { is_sample: boolean; source: string | null; observed_on: string | null };

/** "This is a sample fare, not a checked fare (source: sample, written 2026-12-18)." */
export function sayLine(kind: "fare" | "price" | "listing" | "guide", row: Sourced): string {
	if (kind === "guide") return `Source: ${row.source ?? "unknown"}\nChecked on ${row.observed_on ?? "an unknown date"}.`;
	if (kind === "listing") {
		return row.is_sample
			? `This is a sample listing, not a real farmer's (source: sample, written ${row.observed_on ?? "undated"}).`
			: `Posted by the farmer on KwaraOne on ${row.observed_on ?? "an unknown date"}; KwaraOne has not checked it.`;
	}
	return row.is_sample
		? `This is a sample ${kind}, not a checked ${kind} (source: ${row.source ?? "sample"}, written ${row.observed_on ?? "undated"}).`
		: `Published estimate, ${row.source ?? "source unknown"}, ${row.observed_on ?? "undated"}.`;
}

export function priceSource(rows: Sourced[], yoruba = false): string {
	if (!yoruba) return sayAll("price", rows);
	const samples = rows.filter(r => r.is_sample);
	const published = rows.filter(r => !r.is_sample);
	const date = (rs: Sourced[]) => rs.map(r => r.observed_on ?? "").sort().at(-1) || "ọjọ́ kò dájú";
	const sources = [...new Set(published.map(r => r.source || "a kò mọ orísun"))].join(", ");
	return [
		samples.length && `Àwọn iye owó tí a sàmì sí “sample” jẹ́ àpẹẹrẹ tí a kò tíì ṣàyẹ̀wò. A kọ wọ́n sílẹ̀ ní ${date(samples)}.`,
		published.length && `Orísun ìṣirò tí a tẹ̀ jáde: ${sources}. Ọjọ́ tuntun jù lọ: ${date(published)}.`,
	].filter(Boolean).join(" ");
}

/**
 * One line for a whole result, so a reply never carries two label lines. Harvest searches can mix
 * sample listings and farmers' own posts; those get a single combined line.
 */
export function sayAll(kind: "fare" | "price" | "listing", rows: Sourced[]): string {
	if (rows.length <= 1) return rows[0] ? sayLine(kind, rows[0]) : "";
	const latestDate = (rs: Sourced[]) => rs.map((r) => r.observed_on ?? "").sort().at(-1);
	const samples = rows.filter((r) => r.is_sample);
	const others = rows.filter((r) => !r.is_sample);
	if (kind === "listing") {
		const written = latestDate(samples);
		const posted = latestDate(others);
		const sampleSource = `(source: sample, ${written ? `latest sample written ${written}` : "date unknown"})`;
		const postingDate = posted ? `latest on ${posted}` : "posting date unknown";
		if (!others.length) return `All listings are sample data ${sampleSource}.`;
		if (!samples.length) return `Posted by the farmers on KwaraOne, ${postingDate}. KwaraOne has not checked these listings.`;
		return `Listings marked (sample) are sample data ${sampleSource}. The others were posted by farmers on KwaraOne, ${postingDate}. KwaraOne has not checked them.`;
	}
	const lines = [...new Set(rows.map((r) => sayLine(kind, r)))];
	if (lines.length === 1) return lines[0]!;
	const latest = (rs: Sourced[]) => latestDate(rs) || "undated";
	const sources = [...new Set(others.map((r) => r.source ?? "source unknown"))].join("; ");
	if (!samples.length) return `Published estimates, ${sources}, latest ${latest(others)}.`;
	if (!others.length) return sayLine(kind, samples.reduce((x, y) => ((y.observed_on ?? "") > (x.observed_on ?? "") ? y : x)));
	return `Figures marked sample are samples, not checked ${kind}s (written ${latest(samples)}); the others are published estimates (${sources}, latest ${latest(others)}).`;
}

const DATE = /\b\d{4}-\d{2}-\d{2}\b|\b(\d{1,2} )?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* \d{4}\b/i;
const LABEL_WORDS = /\b(sample|source|checked|written|published estimates?|posted by (the )?(farmers?|employers?|sellers?|landlords?|agents?))\b/i;
const LABEL_PHRASES = /\b(published estimates?|sample (data|price|prices|fare|fares|listing|listings|jobs?|items?|rooms?|houses?|places?)|not (a |been )?checked|has not checked|hasn't checked|not a real (farmer|employer|seller|landlord|agent)|not (from )?real (farmers|employers|sellers|landlords|agents)|unchecked)\b/i;

/** A sentence that only labels where figures came from (sample, source, date), with no figure of its own. */
function isLabelSentence(s: string): boolean {
	if (/₦|\bper\b/i.test(s)) return false;
	if (!LABEL_WORDS.test(s)) return false;
	return DATE.test(s) || LABEL_PHRASES.test(s);
}

/**
 * The reply with every label line the agent wrote (exact copies, rewordings, its own
 * "checked <date>" lines) taken out, and the exact lines from the tools added once at the end.
 */
export function fixLabelLines(reply: string, sayLines: string[]): string {
	if (sayLines.length === 0) return reply;
	let text = reply;
	// Exact copies of a whole say line, then of each of its lines (the agent may copy just one).
	for (const line of sayLines.flatMap((l) => [l, ...l.split("\n").filter((x) => x.trim().length > 20)])) text = text.split(line).join("");
	// The agent's own copy of a source link from a label line (bare, in a sentence or as a markdown link).
	const urls = sayLines.flatMap((l) => l.match(/https?:\/\/\S+?(?=[.,;)]?(\s|$))/g) ?? []).map((u) => u.replace(/^https?:\/\//, "").replace(/\/$/, ""));
	const hasSourceUrl = (s: string) => urls.some((u) => s.includes(u));
	// What's left of a label the agent quoted or styled: "", **, (), _ _.
	text = text.replace(/(["“”'*_(])\s*([”"'*_)])/g, (m, a: string, b: string) => (/["“”']/.test(a) && /["“”']/.test(b)) || a === b || (a === "(" && b === ")") ? "" : m);
	const kept = text.split("\n").map((raw) => {
		const bullet = raw.match(/^\s*(?:[-*•]|\d+[.)])\s+/)?.[0] ?? "";
		const body = raw.slice(bullet.length);
		const sentences = body.split(/(?<=[.!?])\s+(?=[A-Z(])/);
		const left = sentences.filter((s) => s.trim() && !isLabelSentence(s) && !hasSourceUrl(s)).join(" ").trim();
		if (!left || /^[.,;:()"“”'*_\s]*$/.test(left)) return raw.trim() === "" ? "" : null;
		return bullet + left;
	});
	const body = kept
		.filter((l): l is string => l !== null)
		.join("\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
	return `${body}\n\n${collapseSampleLines(sayLines).join("\n")}`;
}

/** Sample lines of one kind that differ only by date ("written 2026-12-18" / "2026-12-19") become one, with the latest date. */
function collapseSampleLines(lines: string[]): string[] {
	const SAMPLE = /^This is a sample (\w+), not a checked \1 \(source: sample, written (\S+)\)\.$/;
	const latest = new Map<string, string>();
	for (const l of lines) {
		const m = l.match(SAMPLE);
		if (m && (!latest.has(m[1]!) || m[2]! > latest.get(m[1]!)!)) latest.set(m[1]!, m[2]!);
	}
	const out: string[] = [];
	for (const l of lines) {
		const m = l.match(SAMPLE);
		const line = m ? `This is a sample ${m[1]}, not a checked ${m[1]} (source: sample, written ${latest.get(m[1]!)}).` : l;
		if (!out.includes(line)) out.push(line);
	}
	return out;
}
