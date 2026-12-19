// One-off import. Discard addresses, unrelated tags and all contact data.
// Run with a saved Overpass JSON response, or omit the file to refresh.
import { readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const query = "[out:json][timeout:150][bbox:8.38,4.43,8.61,4.73];(way[highway][highway!~\"^(construction|proposed|abandoned|razed)$\"];node[highway];node[barrier];node[name~\"junction|roundabout|round about|garage|motor park|flyover|olunlade\",i];relation[type=restriction];);out body;>;out skel qt;";
const file = process.argv[2];
const raw = file ? readFileSync(file, "utf8") : await fetch("https://overpass-api.de/api/interpreter", {
	method: "POST", body: new URLSearchParams({ data: query }), headers: { "User-Agent": "KwaraOne Ilorin road import" },
}).then((r) => r.text());
type Element = { id: number; type: string; lat: number; lon: number; tags?: Record<string, string>; nodes?: number[] };
const data = JSON.parse(raw) as { elements: Element[]; remark?: string; osm3s: { timestamp_osm_base: string } };
if (data.remark || !data.elements.length) throw Error(data.remark ?? "Empty Overpass response");
// Never silently ignore a new turn restriction. This extract contains zero.
if (data.elements.some((e) => e.type === "relation")) throw Error("Review new turn restrictions before refreshing");
const keep = /^(access|barrier|highway|junction|surface|maxspeed|oneway|vehicle|motor_vehicle|motorcycle|motorcar|taxi|psv|foot|oneway:foot|oneway:taxi|oneway:motorcar|oneway:motorcycle|motorroad|area|bridge|tunnel|layer|ref)$/;
const tags = (e: Element) => Object.fromEntries(Object.entries(e.tags ?? {}).filter(([k]) => keep.test(k)));
const used = new Set<number>();
const ways = data.elements.filter((e) => e.type === "way" && e.tags?.highway).map((e) => {
	e.nodes!.forEach((id) => used.add(id));
	const road = e.tags!.name?.split(",")[0]?.trim() ?? "";
	const name = /^(?:[\p{L} .'-]+ )(?:road|rd|way|street|st|avenue|lane|close|expressway)$|^(?:Lajorin|Sulu Gambari)$/iu.test(road) ? road : "";
	return [e.id, e.nodes, tags(e), name];
});
const nodes = new Map<number, unknown[]>();
for (const e of data.elements) {
	if (e.type !== "node" || !used.has(e.id) || (nodes.has(e.id) && !e.tags)) continue;
	const t = tags(e);
	nodes.set(e.id, [e.id, Math.round(e.lat * 1e7), Math.round(e.lon * 1e7), ...(Object.keys(t).length ? [t] : [])]);
}
if (nodes.size !== used.size || ways.length < 10000) throw Error("Partial network");
const network = { timestamp: data.osm3s.timestamp_osm_base, nodes: [...nodes.values()], ways };
writeFileSync("supabase/seed/osm/ilorin-roads.json.gz", gzipSync(JSON.stringify(network), { level: 9 }));
console.log(network.timestamp, nodes.size, "nodes", ways.length, "ways");
