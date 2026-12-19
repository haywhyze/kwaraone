import { redirect } from "next/navigation";
import { getProvider } from "@/lib/miniapp/server";
import { getProviderId } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function ManageIndex() {
	const id = await getProviderId();
	const provider = id ? await getProvider(id) : null;
	redirect(provider ? `/manage/${encodeURIComponent(provider.miniapp)}` : "/manage/login");
}
