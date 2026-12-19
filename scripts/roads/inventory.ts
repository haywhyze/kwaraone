import { writeFileSync } from "node:fs";
import { bestTrip, MAX_STEPS, type Leg } from "../../src/lib/transit.ts";
import { accessWalks, junctionIds, roadDate, roadIndex } from "../../src/lib/roads.generated.ts";
import { junctionIndex } from "../../src/lib/junctions.generated.ts";
import { junctionLabel } from "../../src/lib/junction-names.ts";
import { TRANSFER_HUBS, CHANGE_AFTER_METRES } from "../../src/lib/shared-rides.ts";
import { formatDistance, type NetworkData } from "../../src/lib/trip-map.ts";

type Graph = Map<string, Leg[]>;
const coded = (s: string) => /^J\d+$/.test(s);
const labels = { keke: "keke", cab: "cab", okada: "okada", ride: "vehicle unspecified", walk: "walk" };
const distinct = (a: string[]) => [...new Set(a)].sort();
const byMode = (legs: Leg[]) => [...Map.groupBy(legs, l => labels[l.mode])].sort(([a], [b]) => a.localeCompare(b));

/** Run with the same offline fixture as the planner's route tests. */
export function writeInventory(core: Graph, expanded: Graph, network: NetworkData, shared: Graph) {
	const names = [...core.keys()].sort();
	const other = [...expanded.keys()].filter(s => !core.has(s)).sort();
	const landmarks = other.filter(n => !coded(n));
	const junctions = other.filter(coded);
	const direct = [...core.values()].flat();
	const rides = direct.filter(l => l.mode !== "walk");
	const pairs = distinct(rides.map(l => [l.from, l.to].sort().join("|")));
	const services = distinct(rides.map(l => [l.from, l.to].sort().join("|") + "|" + l.mode));
	const reachable = names.reduce((n, from, i) =>
		n + names.slice(i + 1).filter(to => bestTrip(shared, from, to, null)).length, 0);
	const extra = [...expanded.values()].flat().filter(l => l.via);
	const destinations = distinct(extra.map(l => l.to));
	const published = distinct(rides.filter(l => !l.isSample).map(l => [l.from, l.to].sort().join("|") + "|" + l.mode));
	const pins = Object.values(junctionIds).map(name => junctionIndex.names.indexOf(name));
	const coverage = (["cab", "keke", "okada"] as const).map(mode => {
		const links = junctionIndex.graph[mode];
		let count = 0;
		for (const start of pins) {
			const reached = new Set([start]);
			for (const at of reached) for (const [next] of links[at]!) reached.add(next);
			count += pins.filter(end => end !== start && reached.has(end)).length;
		}
		return `| ${mode} | ${links.flat().length.toLocaleString("en-US")} | ${count.toLocaleString("en-US")} |`;
	});
	const doc = [
		"# Ilorin transit graph",
		"",
		`Based on the [fare seeds](../supabase/seed/fares.csv), [sample corridors](../src/lib/sample-corridors.ts) and [OpenStreetMap road data](../supabase/seed/osm/README.md) dated ${roadDate}. Run \`pnpm routes:test --inventory\` after rebuilding the roads to refresh this file.`,
		"",
		"## Routes generated from roads",
		"",
		`The road graph connects **${pins.length} major junctions** and includes ${junctionIndex.names.length} distinct junctions and stop anchors in total. It stores ${Object.values(junctionIndex.graph).flat(2).length.toLocaleString("en-US")} directed links, including ${junctionIndex.graph.walk.flat().length.toLocaleString("en-US")} walking links. The planner combines them on request. Each direction counts separately, giving ${(pins.length * (pins.length - 1)).toLocaleString("en-US")} possible junction pairs per vehicle.`,
		"",
		"| Mode | Directed links | Reachable junction pairs |",
		"| --- | ---: | ---: |",
		...coverage,
		"",
		"These counts measure road access. Service and transfer points are estimates. Published fares stay intact. The default is a shared cab or keke. Ask explicitly for a charter or bike.",
		"",
		`Sample shared rides change at the next major stop on the path or the first mapped junction or pickup at or beyond ${CHANGE_AFTER_METRES / 1000} km, whichever comes first. Each boarding starts a new fare and adds three minutes. Pins within 100 m of a boarding or destination count as the same intersection. Distance alone never triggers a transfer in the last 250 m. A short conditional extension past the final stop keeps its walking fallback. Without a suitable intermediate stop the ride continues to the destination.`,
		"",
		`The ${TRANSFER_HUBS.size} sample transfer landmarks are ${[...TRANSFER_HUBS].map(name => name === "Tanke" ? "Tanke Junction" : name).join(", ")}.`,
		"",
		"On the map, open Junctions, pick a starting point and tap the destination. Choose **Plan trip in chat** to review the trip before sending. You can also type named stops such as “Pakata Roundabout to Ilorin Train Station”.",
		"",
		"## Existing fares and corridors",
		"",
		`The core graph has **${names.length} nodes**. There are **${pairs.length} direct ride pairs**. Counting each vehicle option separately gives **${services.length} rides**. Each pair is counted once for both directions. There are ${(direct.length - rides.length) / 2} additional walking links. Together these make ${direct.length} directed edges.`,
		"",
		`Only ${published.length} of the ${services.length} ride options have published fare estimates. The rest use sample fares. With transfers, the planner connects ${reachable.toLocaleString("en-US")} of the ${(names.length * (names.length - 1) / 2).toLocaleString("en-US")} possible pairs within ${MAX_STEPS} steps in daytime, with no mode preference. Time restrictions can reduce coverage.`,
		"",
		"| Mode | Two-way connections |",
		"| --- | ---: |",
		...byMode(direct).map(([mode, legs]) => `| ${mode} | ${legs.length / 2} |`),
		"",
		`Including the ${landmarks.length} additional named places and ${junctions.length} unnamed junctions gives **${expanded.size} distinct endpoints**. The map file contains ${network.paths.length.toLocaleString("en-US")} directed paths, including ${network.paths.filter(p => p.mode === "walk").length.toLocaleString("en-US")} walking paths. Many of these load only for a particular trip.`,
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
		doc.push(`| ${junctionLabel(name)} | ${accessWalks[name]} | ${options.join(" • ")} |`);
	}
	doc.push("", "## Junctions without a local name", "",
		"Several junctions can share a landmark. Selecting a pin keeps its exact location. The nearest boarding stop on foot may differ from the nearest landmark.", "",
		"| Map label | Junctions |", "| --- | ---: |");
	const labels = Map.groupBy(junctions, name => junctionLabel(name));
	for (const label of [...labels.keys()].sort()) {
		doc.push(`| ${label} | ${labels.get(label)!.length} |`);
	}
	writeFileSync("docs/TRANSIT_GRAPH.md", doc.join("\n") + "\n");
}
