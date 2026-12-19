type Pixel = { x: number; y: number };

export const STOP_RADIUS = 13;
const spacing = STOP_RADIUS * 2 + 8; // white rims and a gap between tap targets
const distance = (a: Pixel, b: Pixel) => Math.hypot(a.x - b.x, a.y - b.y);

// Work in screen pixels. Leave clear stops in place and reserve their space
// before moving crowded numbers, so a pickup never covers the next transfer.
export function placeStopLabels(anchors: Pixel[], width?: number, allPins = false): Pixel[] {
	// Leaflet zoom occupies the top left 50 × 90 px. All pins occupies the
	// top right 92 × 56 px. Keep the full numbered circle clear of both.
	const blocked = ({ x, y }: Pixel) => width !== undefined && (
		(x < 68 && y < 108 && x >= -STOP_RADIUS && y >= -STOP_RADIUS) ||
		(allPins && x > width - 110 && y < 74 && x <= width + STOP_RADIUS && y >= -STOP_RADIUS)
	);
	const neighbours = anchors.map((point, i) => anchors
		.filter((other, j) => j !== i && distance(point, other) < spacing)
		.sort((a, b) => distance(point, a) - distance(point, b))[0]);
	const placed = anchors.filter((point, i) => !neighbours[i] && !blocked(point));

	return anchors.map((point, i) => {
		const near = neighbours[i];
		if (!near && !blocked(point)) return point;
		// Try the direction away from the nearest stop first, then fan out
		// around it. Identical points get separate positions too.
		const away = near ? Math.atan2(point.y - near.y, point.x - near.x) : Math.PI / 2;
		for (let radius = 22; ; radius += spacing) {
			for (const turn of [0, 1, -1, 2, -2, 3, -3, 4]) {
				const angle = away + turn * Math.PI / 4;
				const label = {
					x: point.x + Math.round(radius * Math.cos(angle)),
					y: point.y + Math.round(radius * Math.sin(angle)),
				};
				if (blocked(label)) continue;
				if (placed.some(p => distance(label, p) < spacing)) continue;
				if (anchors.some(p => distance(label, p) < STOP_RADIUS + 6)) continue;
				placed.push(label);
				return label;
			}
		}
	});
}
