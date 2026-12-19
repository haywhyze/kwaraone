import { getRequestPage } from "@/lib/miniapp/server";
import { getProviderId, getResidentSession } from "@/lib/session";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store" };

/** Bookings can include names and clinic details. A short reference is only a lookup key. */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
	const code = (await params).code;
	if (!/^RQ-\d{4,6}$/i.test(code)) return Response.json({ error: "Not a request code." }, { status: 400, headers });
	const [resident, provider] = await Promise.all([getResidentSession(), getProviderId()]);
	const page = await getRequestPage(code, resident, provider);
	if (!page) return Response.json({ error: "Open this request in the browser you used to book or sign in as its provider." }, { status: 404, headers });
	return Response.json(page, { headers });
}
