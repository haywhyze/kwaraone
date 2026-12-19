type Pixel = { x: number; y: number };

export const STOP_RADIUS = 13;
const spacing = STOP_RADIUS * 2 + 8; // white rims and a gap between tap targets
const distance = (a: Pixel, b: Pixel) => Math.hypot(a.x - b.x, a.y - b.y);

// Work in screen pixels. Leave clear stops in place and reserve their space
// before moving crowded numbers, so a pickup never covers the next transfer.
export function placeStopLabels(anchors: Pixel[]): Pixel[] {
	const neighbours = anchors.map((point, i) => anchors
		.filter((other, j) => j !== i && distance(point, other) < spacing)
		.sort((a, b) => distance(point, a) - distance(point, b))[0]);
	const placed = anchors.filter((_, i) => !neighbours[i]);

	return anchors.map((point, i) => {
		const near = neighbours[i];
		if (!near) return point;
		// Try the direction away from the nearest stop first, then fan out
		// around it. Identical points get separate positions too.
		const away = Math.atan2(point.y - near.y, point.x - near.x);
		for (let radius = 22; ; radius += spacing) {
			for (const turn of [0, 1, -1, 2, -2, 3, -3, 4]) {
				const angle = away + turn * Math.PI / 4;
				const label = {
					x: point.x + Math.round(radius * Math.cos(angle)),
					y: point.y + Math.round(radius * Math.sin(angle)),
				};
				if (placed.some(p => distance(label, p) < spacing)) continue;
				if (anchors.some(p => distance(label, p) < STOP_RADIUS + 6)) continue;
				placed.push(label);
				return label;
			}
		}
	});
}
