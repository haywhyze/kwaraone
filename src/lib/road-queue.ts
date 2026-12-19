export type Entry<T> = { node: T; cost: number };
export function push<T>(heap: Entry<T>[], item: Entry<T>) {
	let i = heap.length;
	while (i > 0) {
		const parent = (i - 1) >> 1;
		if (heap[parent]!.cost <= item.cost) break;
		heap[i] = heap[parent]!;
		i = parent;
	}
	heap[i] = item;
}
export function pop<T>(heap: Entry<T>[]) {
	const first = heap[0]!;
	const last = heap.pop()!;
	if (heap.length) {
		let i = 0;
		while (2 * i + 1 < heap.length) {
			let child = 2 * i + 1;
			if (heap[child + 1] && heap[child + 1]!.cost < heap[child]!.cost) child++;
			if (heap[child]!.cost >= last.cost) break;
			heap[i] = heap[child]!;
			i = child;
		}
		heap[i] = last;
	}
	return first;
}
