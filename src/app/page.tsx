export default function Home() {
	return (
		<main className="flex min-h-dvh flex-col justify-center px-6 py-12">
			<div className="mx-auto w-full max-w-md">
				<div
					aria-hidden
					className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-green-700 text-2xl font-bold text-white"
				>
					K
				</div>
				<h1 className="text-4xl font-bold tracking-tight text-green-800">KwaraOne</h1>
				<p className="mt-3 text-lg leading-snug text-neutral-700">Ask me anything about getting things done in Kwara</p>
			</div>
		</main>
	);
}
