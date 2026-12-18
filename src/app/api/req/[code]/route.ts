import { getRequestPage } from "@/lib/miniapp/server";

export const dynamic = "force-dynamic";

/** A request and its timeline for /req/[code]. Anyone with the code can follow it; no private fields. */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
	const code = (await params).code;
	if (!/^RQ-\d{4,6}$/i.test(code)) return Response.json({ error: "Not a request code." }, { status: 400 });
	const page = await getRequestPage(code);
	if (!page) return Response.json({ error: "No request with that code." }, { status: 404 });
	return Response.json(page, { headers: { "Cache-Control": "no-store" } });
}
