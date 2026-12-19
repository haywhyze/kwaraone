import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { nearestPickup, type PickupNetwork } from "../../src/lib/pickup.ts";
import { pickupStops } from "../../src/lib/pickups.generated.ts";
import { search, type Vertex } from "./network.ts";

export function checkPickups(vertices: Map<number, Vertex>, stops: [string, number, number][]) {
	const data: PickupNetwork = JSON.parse(readFileSync("public/ilorin-pickups.json", "utf8"));
	const at = (latitude: number, longitude: number, accuracy = 10) => nearestPickup({ latitude, longitude, accuracy }, data);
	const positions = new Map([...vertices.values()].map(v => [[v.lat, v.lng].join(), v]));
	const hubs = new Map<Vertex, string>();
	assert.deepEqual(data.stops, pickupStops);
	for (const [name, lat, lng] of stops) {
		if (!pickupStops.includes(name)) continue;
		hubs.set(positions.get([lat, lng].join())!, name);
		const walk = at(lat, lng);
		assert.equal(walk?.stop, name);
		assert.equal(walk.metres, 0);
	}
	assert.equal(hubs.size, pickupStops.length);
	// Compare the reverse index with independent forward, directed foot
	// searches on the original road extract from across the city.
	let count = 0;
	for (let i = 0; i < data.nodes.length; i += 997) {
		const [lat, lng, next] = data.nodes[i]!;
		if (next === null || next < 0) continue;
		const origin = positions.get([lat, lng].join())!;
		const route = search(origin, "walk", new Set(hubs.keys()), 1200);
		const candidates = [...hubs].map(([node, name]) => ({ name, metres: route(node)?.metres ?? Infinity }));
		const walk = at(lat, lng);
		assert(walk);
		assert.equal(walk.metres, Math.min(...candidates.map(r => r.metres)));
		assert(candidates.some(r => r.name === walk.stop && r.metres === walk.metres));
		count++;
	}
	assert(count >= 10);
	const fix = at(8.4889764, 4.5644183);
	assert.equal(fix?.stop, "Post Office");
	assert.equal(fix.metres, 277);
	assert(fix.points.length > 2);
	assert.equal(at(8.4889764, 4.5644183, 200), null);
	assert.equal(at(NaN, 4.56), null);
	assert.equal(at(6.52, 3.38), null);

	// Mid-segment projection, pedestrian one-way, disconnected closer
	// street, and a route too far to walk. No crow-flight fallback.
	const fake: PickupNetwork = { timestamp: data.timestamp, stops: ["West", "East"],
		nodes: [[8.5, 4.5, -1, 1], [8.5, 4.51, -2, 0]] };
	const middle = () => nearestPickup({ latitude: 8.5, longitude: 4.502, accuracy: 10 }, fake);
	assert.equal(middle()?.metres, 220);
	assert.equal(middle()?.stop, "West");
	fake.nodes[1]!.pop();
	assert.equal(middle()?.stop, "East");
	assert.equal(middle()?.metres, 880);
	fake.nodes[1]![1] = 4.52;
	assert.equal(middle(), null);
	fake.nodes = [[8.5001, 4.5, -1, 1], [8.5001, 4.51, -2, 0], [8.5, 4.5, null, 3], [8.5, 4.51, null, 2]];
	assert.equal(middle(), null);
	console.log("PASS", hubs.size, "pickup stops,", count, "shortest walks, projection, access and coverage");
}
