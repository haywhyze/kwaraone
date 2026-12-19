import { writeFileSync } from "node:fs";
import { bestTrip, MAX_STEPS, type Leg } from "../../src/lib/transit.ts";
import { accessWalks, roadDate, roadIndex } from "../../src/lib/roads.generated.ts";
import { formatDistance, type NetworkData } from "../../src/lib/trip-map.ts";

type Graph = Map<string, Leg[]>;
const coded = (s: string) => /^J\d+$/.test(s);
const labels = { keke: "keke", cab: "cab", okada: "okada", ride: "vehicle unspecified", walk: "walk" };
const distinct = (a: string[]) => [...new Set(a)].sort();
const byMode = (legs: Leg[]) => [...Map.groupBy(legs, l => labels[l.mode])].sort(([a], [b]) => a.localeCompare(b));

/** Run with the same offline fixture as the planner's route tests. */
export function writeInventory(core: Graph, expanded: Graph, network: NetworkData) {
	const names = [...core.keys()].sort();
	const other = [...expanded.keys()].filter(s => !core.has(s)).sort();
	const landmarks = other.filter(n => !coded(n));
	const junctions = other.filter(coded);
	const direct = [...core.values()].flat();
	const rides = direct.filter(l => l.mode !== "walk");
	const pairs = distinct(rides.map(l => [l.from, l.to].sort().join("|")));
	const services = distinct(rides.map(l => [l.from, l.to].sort().join("|") + "|" + l.mode));
	const reachable = names.reduce((n, from, i) =>
		n + names.slice(i + 1).filter(to => bestTrip(core, from, to, null)).length, 0);
	const extra = [...expanded.values()].flat().filter(l => l.via);
	const destinations = distinct(extra.map(l => l.to));
	const published = distinct(rides.filter(l => !l.isSample).map(l => [l.from, l.to].sort().join("|") + "|" + l.mode));
	const doc = [
		"# Ilorin transit graph",
		"",
		`Based on the [fare seeds](../supabase/seed/fares.csv), [sample corridors](../src/lib/sample-corridors.ts) and [OpenStreetMap road data](../supabase/seed/osm/README.md) dated ${roadDate}. Run \`pnpm routes:test --inventory\` after rebuilding the roads to refresh this file.`,
		"",
		`The core graph has **${names.length} nodes**. There are **${pairs.length} direct ride pairs**. Counting each vehicle option separately gives **${services.length} rides**. Each pair is counted once for both directions. There are ${(direct.length - rides.length) / 2} additional walking links. Together these make ${direct.length} directed edges.`,
		"",
		`Only ${published.length} of the ${services.length} ride options have published fare estimates. The rest use sample fares. With transfers, the planner connects ${reachable.toLocaleString("en-US")} of the ${(names.length * (names.length - 1) / 2).toLocaleString("en-US")} possible pairs within ${MAX_STEPS} steps in daytime, with no mode preference. Time restrictions can reduce coverage.`,
		"",
		"| Mode | Two-way connections |",
		"| --- | ---: |",
		...byMode(direct).map(([mode, legs]) => `| ${mode} | ${legs.length / 2} |`),
		"",
		`Including the ${landmarks.length} additional named places and ${junctions.length} junction codes gives **${expanded.size} distinct endpoints**. The map file contains ${network.paths.length.toLocaleString("en-US")} directed paths, including ${network.paths.filter(p => p.mode === "walk").length.toLocaleString("en-US")} walking paths. Many of these load only for a particular trip.`,
		"",
		"## Core nodes and their direct connections",
		"",
		"Each row lists the destinations reachable in one step. A destination can appear under multiple modes. The same connection appears at both ends.",
		"",
		"| Node | Direct neighbours by mode |",
		"| --- | --- |",
	];
	for (const name of names) {
		const links = byMode(core.get(name)!).map(([mode, legs]) => `**${mode}** · ${distinct(legs.map(l => l.to)).join(" • ")}`);
		doc.push(`| ${name} | ${links.join("<br>")} |`);
	}
	doc.push("", "## Additional named endpoints", "",
		"Each place has a mapped walking connection. Distances below run from the associated stop to the place.", "",
		"| Place | Stop | Walk |", "| --- | --- | ---: |");
	for (const name of landmarks) {
		const stop = accessWalks[name]!;
		doc.push(`| ${name} | ${stop} | ${formatDistance(roadIndex[[stop, name, "walk"].join("|")]![1])} |`);
	}
	doc.push("", "## Possible same-road drop-offs", "",
		`The planner can suggest ${extra.length} one-way extensions to ${destinations.length} endpoints (${destinations.filter(s => !coded(s)).length} named places and ${destinations.filter(coded).length} junctions). These are sample options based on road geometry. Confirm with the driver before boarding. If they stop earlier, the planner gives the walking distance.`, "",
		"| Destination | Via | Ask at |", "| --- | --- | --- |");
	for (const name of destinations.sort((a,b) => Number(coded(a)) - Number(coded(b)))) {
		const options = extra.filter(l => l.to === name).map(l => `${l.from} (${l.mode})`).sort();
		doc.push(`| ${name} | ${accessWalks[name]} | ${options.join(" • ")} |`);
	}
	doc.push("", "## Junctions without a local name", "",
		"Each code identifies one mapped junction. Codes are grouped by the stop used for walking access. Named junctions already appear above.", "",
		"| Stop | Junction codes |", "| --- | --- |");
	for (const stop of distinct(junctions.map(n => accessWalks[n]!))) {
		doc.push(`| ${stop} | ${junctions.filter(n => accessWalks[n] === stop).join(" • ")} |`);
	}
	writeFileSync("docs/TRANSIT_GRAPH.md", doc.join("\n") + "\n");
}
