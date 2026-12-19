import { photoBlob } from "@/lib/photo";
import { CLIP_SECONDS, VIDEO_BYTES } from "@/lib/report-lifecycle";

/** Only pixels cross the canvas. Never fall back to uploading the original file. */
export async function prepareEvidence(file: File): Promise<File> {
	if (!file.size) throw new Error("This file is empty.");
	if (file.type.startsWith("image/")) {
		if (file.size > 20_000_000) throw new Error("Choose a photo under 20 MB.");
		const blob = await photoBlob(file, 1280).catch(() => null);
		if (!blob?.size) throw new Error("Couldn’t resize that photo. Try a JPEG.");
		return new File([blob], "report.jpg", { type: "image/jpeg" });
	}
	if (!file.type.startsWith("video/")) throw new Error("Choose a photo or video.");
	if (file.size > 100_000_000) throw new Error("Choose a video under 100 MB.");
	const clip = await recordClip(file).catch(() => null);
	if (!clip?.size) throw new Error("Couldn’t make a clip on this device. Try another video or a photo.");
	if (clip.size > VIDEO_BYTES) throw new Error("The clip exceeds 2 MB. Try a shorter video.");
	return clip;
}

// Muted playback supplies frames only. A new container drops GPS tags, audio and other tracks.
async function recordClip(file: File): Promise<File> {
	const mimeType = ["video/mp4;codecs=avc1.42E01E", "video/webm;codecs=vp8", "video/mp4", "video/webm"]
		.find((type) => MediaRecorder.isTypeSupported(type));
	if (!mimeType) throw new Error("No encoder");
	const video = document.createElement("video");
	video.playsInline = true;
	video.muted = true;
	video.preload = "auto";
	const url = URL.createObjectURL(file);
	let stream: MediaStream | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let frame = 0;
	try {
		await new Promise<void>((resolve, reject) => {
			timer = setTimeout(reject, 12_000);
			video.onloadeddata = () => resolve();
			video.onerror = reject;
			video.src = url;
		});
		clearTimeout(timer);
		const canvas = document.createElement("canvas");
		const scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
		canvas.width = 2 * Math.floor(video.videoWidth * scale / 2);
		canvas.height = 2 * Math.floor(video.videoHeight * scale / 2);
		const ctx = canvas.getContext("2d");
		if (!ctx || !canvas.width || !canvas.height) throw new Error("No picture");
		stream = canvas.captureStream(20);
		const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 600_000 });
		const chunks: Blob[] = [];
		await new Promise<void>((resolve, reject) => {
			const stop = () => {
				video.pause();
				if (recorder.state !== "inactive") recorder.stop();
			};
			const draw = () => {
				if (recorder.state === "inactive") return;
				if (video.currentTime >= CLIP_SECONDS) return stop();
				ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
				frame = requestAnimationFrame(draw);
			};
			recorder.ondataavailable = (e) => chunks.push(e.data);
			recorder.onerror = reject;
			recorder.onstop = () => video.currentTime > 0 ? resolve() : reject();
			video.onerror = reject;
			video.onended = stop;
			// Bound stalled playback and background tabs too.
			timer = setTimeout(reject, 15_000);
			video.play().then(() => {
				recorder.start();
				draw();
			}).catch(reject);
		});
		const type = mimeType.split(";")[0]!;
		return new File(chunks, type === "video/mp4" ? "report.mp4" : "report.webm", { type });
	} finally {
		clearTimeout(timer);
		cancelAnimationFrame(frame);
		stream?.getTracks().forEach((track) => track.stop());
		video.pause();
		video.removeAttribute("src");
		video.load();
		URL.revokeObjectURL(url);
	}
}
