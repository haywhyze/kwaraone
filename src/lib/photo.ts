// Browser only: shrinks a photo from the camera or gallery to a JPEG under about 1 MB before it is
// sent to /api/letter. Nothing is saved: the photo lives in memory for the one request.

const MAX_BYTES = 950_000;

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
	return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

async function load(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; done: () => void }> {
	if ("createImageBitmap" in window) {
		try {
			const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
			return { source: bitmap, width: bitmap.width, height: bitmap.height, done: () => bitmap.close() };
		} catch {
			// fall through to an <img>, which reads more formats on some phones
		}
	}
	const url = URL.createObjectURL(file);
	const img = new Image();
	img.src = url;
	try {
		await img.decode();
	} catch {
		URL.revokeObjectURL(url);
		throw new Error("unreadable");
	}
	return { source: img, width: img.naturalWidth, height: img.naturalHeight, done: () => URL.revokeObjectURL(url) };
}

/** Base64 JPEG (no "data:" prefix), longest side at most 1600 px and under about 1 MB. Throws if the file isn't a readable picture. */
export async function shrinkPhoto(file: File): Promise<{ image: string; mediaType: "image/jpeg" }> {
	const picture = await load(file);
	try {
		if (!picture.width || !picture.height) throw new Error("unreadable");
		for (const [side, quality] of [[1600, 0.8], [1400, 0.7], [1200, 0.6], [1000, 0.5], [800, 0.45]] as const) {
			const scale = Math.min(1, side / Math.max(picture.width, picture.height));
			const canvas = document.createElement("canvas");
			canvas.width = Math.max(1, Math.round(picture.width * scale));
			canvas.height = Math.max(1, Math.round(picture.height * scale));
			const ctx = canvas.getContext("2d");
			if (!ctx) throw new Error("unreadable");
			// White behind the picture, so a see-through PNG doesn't turn black as a JPEG.
			ctx.fillStyle = "#fff";
			ctx.fillRect(0, 0, canvas.width, canvas.height);
			ctx.drawImage(picture.source, 0, 0, canvas.width, canvas.height);
			const blob = await toBlob(canvas, quality);
			if (blob && blob.size <= MAX_BYTES) return { image: await base64(blob), mediaType: "image/jpeg" };
		}
		throw new Error("too big");
	} finally {
		picture.done();
	}
}

function base64(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
		reader.onerror = () => reject(new Error("unreadable"));
		reader.readAsDataURL(blob);
	});
}
