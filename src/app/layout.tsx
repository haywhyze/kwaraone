import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
	title: "KwaraOne",
	description: "Ask me anything about getting things done in Kwara",
	applicationName: "KwaraOne",
	icons: {
		icon: [{ url: "/favicon.svg", type: "image/svg+xml" }],
		apple: [{ url: "/icon-192.png", sizes: "192x192" }],
	},
	appleWebApp: { capable: true, title: "KwaraOne", statusBarStyle: "default" },
};

export const viewport: Viewport = {
	width: "device-width",
	initialScale: 1,
	themeColor: [
		{ media: "(prefers-color-scheme: light)", color: "#08694C" },
		{ media: "(prefers-color-scheme: dark)", color: "#0B1716" },
	],
};

// Runs before first paint so the page never flashes the wrong theme: the saved choice wins, else
// the phone's own setting. Keep in step with ThemeToggle in components/theme-toggle.tsx.
const themeScript = `try{var t=localStorage.getItem("theme");if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		<html lang="en" suppressHydrationWarning>
			<head>
				<script dangerouslySetInnerHTML={{ __html: themeScript }} />
			</head>
			<body className="antialiased">{children}</body>
		</html>
	);
}
