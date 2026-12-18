import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
	return {
		name: "KwaraOne",
		short_name: "KwaraOne",
		description: "Ask me anything about getting things done in Kwara",
		start_url: "/",
		display: "standalone",
		background_color: "#ffffff",
		theme_color: "#15803d",
		icons: [
			{ src: "/icon-192.png", sizes: "192x192", type: "image/png" },
			{ src: "/icon-512.png", sizes: "512x512", type: "image/png" },
		],
	};
}
