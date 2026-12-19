import "server-only";

import { loadAreas, matchArea, normalise } from "@/lib/areas";
import { authorLabel, parseAuthor, type Identity } from "@/lib/auth/types";
import { SAMPLE_POSTS } from "@/lib/board-samples";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// Neighbourhood board: one area's view of what KwaraOne already holds (reports and fixes, buy and
// sell, job posts) plus residents' own posts, newest first, each with likes and comments.
// Posts, likes and comments live in board_posts, board_likes and board_comments (migration
// 20261219100000_neighbourhood_board.sql). No private messages and no contact details: a post or
// comment with a phone number, email or link is refused, and listing cards leave out how to reach
// the poster. A flagged post is hidden from everyone until an officer reviews it.

export type BoardCard = {
	key: string;
	type: "post" | "report" | "fix" | "buysell" | "job" | "gig" | "hall";
	tag: string;
	who: string;
	/** A signed-in poster's home area, and whether their phone was verified (demo). */
	whoArea?: string | null;
	verified?: boolean;
	area: string;
	at: string;
	text: string;
	detail?: string;
	href?: string;
	isSample: boolean;
	canFlag: boolean;
	likes: number;
	liked: boolean;
	comments: { id: string; author: string; authorArea: string | null; verified: boolean; body: string; at: string; isSample: boolean }[];
};
export type BoardFeed = { area: string; areas: string[]; cards: BoardCard[]; postsReady: boolean };
export type FlaggedPost = { id: string; area: string; kind: string; author: string; body: string; flaggedAt: string | null; createdAt: string };

type PostRow = { id: string; area: string; kind: string; author: string; body: string; status: string; is_sample: boolean; flagged_at: string | null; created_at: string };
type CommentRow = { id: string; item_key: string; author: string; body: string; is_sample: boolean; created_at: string };

export class BoardError extends Error {}
/** Posting and commenting need a signed-in resident. */
export class SignInNeeded extends BoardError {
	constructor() {
		super("Sign in to post or comment.");
	}
}

const CONTACT = /(\+?\d[\d\s().-]{7,}\d)|([\w.+-]+@[\w-]+\.[\w.]+)|(https?:\/\/|www\.)|(\b[\w-]+\.(com|ng|org|net|me|ly)\b)|(@\w{3,})/i;
/** Tidy text for a post or comment; throws if it carries a phone number, email, link or handle. */
export function cleanText(raw: unknown, max: number): string {
	const text = String(raw ?? "").replace(/\s+/g, " ").trim();
	if (text.length < 3) throw new BoardError("Write a little more.");
	if (text.length > max) throw new BoardError(`Keep it under ${max} characters.`);
	if (CONTACT.test(text)) throw new BoardError("Posts can't include phone numbers, emails, links or handles. The board has no private contact.");
	return text;
}

// ---- stores: Supabase in the app; an in-memory one (BOARD_STORE=memory) for local testing before the migration is applied.

interface Store {
	posts(area: string): Promise<PostRow[]>;
	addPost(row: { area: string; kind: string; body: string; session: string; author: string }): Promise<PostRow>;
	likes(keys: string[]): Promise<{ item_key: string; session: string }[]>;
	like(key: string, session: string): Promise<void>;
	comments(keys: string[]): Promise<CommentRow[]>;
	addComment(row: { item_key: string; body: string; session: string; author: string }): Promise<void>;
	flag(id: string): Promise<boolean>;
	flagged(): Promise<PostRow[]>;
	review(id: string, status: "visible" | "removed", office: string): Promise<boolean>;
	hasPost(id: string): Promise<boolean>;
}

const POST_COLS = "id, area, kind, author, body, status, is_sample, flagged_at, created_at";

const supabaseStore: Store = {
	async posts(area) {
		const { data, error } = await createSupabaseAdminClient().from("board_posts").select(POST_COLS).eq("area", area).eq("status", "visible").order("created_at", { ascending: false }).limit(40);
		if (error) throw error;
		return data as PostRow[];
	},
	async addPost(row) {
		const { data, error } = await createSupabaseAdminClient().from("board_posts").insert(row).select(POST_COLS).single();
		if (error) throw error;
		return data as PostRow;
	},
	async likes(keys) {
		if (!keys.length) return [];
		const { data, error } = await createSupabaseAdminClient().from("board_likes").select("item_key, session").in("item_key", keys);
		if (error) throw error;
		return data;
	},
	async like(key, session) {
		const { error } = await createSupabaseAdminClient().from("board_likes").upsert({ item_key: key, session }, { onConflict: "item_key,session", ignoreDuplicates: true });
		if (error) throw error;
	},
	async comments(keys) {
		if (!keys.length) return [];
		const { data, error } = await createSupabaseAdminClient().from("board_comments").select("id, item_key, author, body, is_sample, created_at").in("item_key", keys).eq("status", "visible").order("created_at");
		if (error) throw error;
		return data as CommentRow[];
	},
	async addComment(row) {
		const { error } = await createSupabaseAdminClient().from("board_comments").insert(row);
		if (error) throw error;
	},
	async flag(id) {
		const { data, error } = await createSupabaseAdminClient().from("board_posts").update({ status: "flagged", flagged_at: new Date().toISOString() }).eq("id", id).eq("status", "visible").select("id");
		if (error) throw error;
		return data.length > 0;
	},
	async flagged() {
		const { data, error } = await createSupabaseAdminClient().from("board_posts").select(POST_COLS).eq("status", "flagged").order("flagged_at", { ascending: false }).limit(50);
		if (error) throw error;
		return data as PostRow[];
	},
	async review(id, status, office) {
		const { data, error } = await createSupabaseAdminClient().from("board_posts").update({ status, reviewed_at: new Date().toISOString(), reviewed_by: office }).eq("id", id).eq("status", "flagged").select("id");
		if (error) throw error;
		return data.length > 0;
	},
	async hasPost(id) {
		const { data, error } = await createSupabaseAdminClient().from("board_posts").select("id").eq("id", id).eq("status", "visible");
		if (error) throw error;
		return data.length > 0;
	},
};

function memoryStore(): Store {
	const g = globalThis as { __board?: { posts: PostRow[]; likes: { item_key: string; session: string }[]; comments: CommentRow[] } };
	if (!g.__board) {
		g.__board = { posts: [], likes: [], comments: [] };
		for (const s of SAMPLE_POSTS) {
			const id = crypto.randomUUID();
			const at = new Date(Date.now() - s.hoursAgo * 3600_000).toISOString();
			g.__board.posts.push({ id, area: s.area, kind: s.kind, author: s.author, body: s.body, status: "visible", is_sample: true, flagged_at: null, created_at: at });
			for (let n = 1; n <= s.likes; n++) g.__board.likes.push({ item_key: `post:${id}`, session: `sample-${n}` });
			for (const c of s.comments) g.__board.comments.push({ id: crypto.randomUUID(), item_key: `post:${id}`, author: c.author, body: c.body, is_sample: true, created_at: at });
		}
	}
	const db = g.__board;
	return {
		posts: async (area) => db.posts.filter((p) => p.area === area && p.status === "visible").sort((a, b) => b.created_at.localeCompare(a.created_at)),
		addPost: async (row) => {
			const post: PostRow = { id: crypto.randomUUID(), area: row.area, kind: row.kind, author: row.author, body: row.body, status: "visible", is_sample: false, flagged_at: null, created_at: new Date().toISOString() };
			db.posts.push(post);
			return post;
		},
		likes: async (keys) => db.likes.filter((l) => keys.includes(l.item_key)),
		like: async (key, session) => void (db.likes.some((l) => l.item_key === key && l.session === session) || db.likes.push({ item_key: key, session })),
		comments: async (keys) => db.comments.filter((c) => keys.includes(c.item_key)),
		addComment: async (row) => void db.comments.push({ id: crypto.randomUUID(), item_key: row.item_key, author: row.author, body: row.body, is_sample: false, created_at: new Date().toISOString() }),
		flag: async (id) => {
			const post = db.posts.find((p) => p.id === id && p.status === "visible");
			if (post) Object.assign(post, { status: "flagged", flagged_at: new Date().toISOString() });
			return Boolean(post);
		},
		flagged: async () => db.posts.filter((p) => p.status === "flagged"),
		review: async (id, status) => {
			const post = db.posts.find((p) => p.id === id && p.status === "flagged");
			if (post) post.status = status;
			return Boolean(post);
		},
		hasPost: async (id) => db.posts.some((p) => p.id === id && p.status === "visible"),
	};
}

const store = (): Store => (process.env.BOARD_STORE === "memory" ? memoryStore() : supabaseStore);

/** True when the board tables aren't there yet (code deployed before the migration). */
const tablesMissing = (err: unknown) => {
	const e = err as { code?: string; message?: string };
	return e?.code === "42P01" || e?.code === "PGRST205" || /board_(posts|likes|comments)/.test(e?.message ?? "");
};

// ---- the feed

/** Same test the gigs job uses: weekend work. */
const WEEKEND = /\b(weekend|weekends|saturday|saturdays|sunday|sundays)\b/i;
const CATEGORY: Record<string, string> = { road: "Road", drainage: "Drainage", waste: "Refuse", power: "Electricity", water: "Water", security: "Safety", other: "Other" };

/** Areas people can pick: named areas and markets, A to Z. */
export async function boardAreas(): Promise<string[]> {
	return (await loadAreas()).filter((a) => a.kind === "area" || a.kind === "market").map((a) => a.name).sort((a, b) => a.localeCompare(b));
}

/** What someone typed or picked, as a known area name (through the shared area lookup), or null. */
export async function resolveArea(text: string | null): Promise<string | null> {
	if (!text?.trim()) return null;
	const names = await boardAreas();
	const exact = names.find((n) => n.toLowerCase() === text.trim().toLowerCase());
	return exact ?? (await matchArea(text))?.name ?? null;
}

export async function getFeed(areaText: string | null, session: string | null): Promise<BoardFeed> {
	const areas = await boardAreas();
	const area = (await resolveArea(areaText)) ?? "Tanke";
	const db = createSupabaseAdminClient();
	const [reports, listings, halls] = await Promise.all([
		db.from("reports").select("code, category, summary, status, fix_note, fixed_at, report_count, is_sample, created_at").eq("area", area).order("created_at", { ascending: false }).limit(25),
		db.from("listings").select("id, job, title, attrs, is_sample, created_at").in("job", ["buysell", "jobs"]).eq("area", area).order("created_at", { ascending: false }).limit(25),
		// Halls people can book for events. Bookings themselves are private and never shown.
		db.from("providers").select("id, name, is_sample, created_at, offerings(attributes)").eq("miniapp", "hall").eq("area", area).limit(10),
	]);
	if (reports.error) throw reports.error;
	if (listings.error) throw listings.error;
	if (halls.error) throw halls.error;

	let postsReady = true;
	let posts: PostRow[] = [];
	try {
		posts = await store().posts(area);
	} catch (err) {
		if (!tablesMissing(err)) throw err;
		postsReady = false;
	}

	const base = { area, likes: 0, liked: false, comments: [] as BoardCard["comments"] };
	const cards: BoardCard[] = [
		...posts.map((p): BoardCard => {
			const by = parseAuthor(p.author);
			return { ...base, key: `post:${p.id}`, type: "post", tag: p.kind === "ask" ? "Ask" : "Share", who: by.name, whoArea: by.area, verified: by.verified && !p.is_sample, at: p.created_at, text: p.body, isSample: p.is_sample, canFlag: true };
		}),
		...(reports.data ?? []).map((r): BoardCard => {
			const fixed = r.status === "fixed";
			const others = r.report_count > 1 ? `${r.report_count} people reported this. ` : "";
			return {
				...base,
				key: `report:${r.code}`,
				type: fixed ? "fix" : "report",
				tag: fixed ? "Fixed" : `Report · ${CATEGORY[r.category] ?? r.category}`,
				who: "Resident",
				at: fixed ? (r.fixed_at ?? r.created_at) : r.created_at,
				text: r.summary,
				detail: fixed ? `${others}Marked fixed${r.fix_note ? `: ${r.fix_note}` : "."}` : `${others}Status: ${String(r.status).replace("_", " ")}.`,
				href: `/r/${r.code}`,
				isSample: r.is_sample,
				canFlag: false,
			};
		}),
		...(listings.data ?? []).map((l): BoardCard => {
			const a = (l.attrs ?? {}) as Record<string, string>;
			const sell = l.job === "buysell";
			const gig = !sell && WEEKEND.test([l.title, ...Object.values(a)].join(" "));
			return {
				...base,
				key: `listing:${l.id}`,
				type: sell ? "buysell" : gig ? "gig" : "job",
				tag: sell ? "For sale" : gig ? "Weekend gig" : "Job",
				who: (sell ? a.contact_name : a.employer) || "Resident",
				at: l.created_at,
				text: l.title,
				detail: sell ? [a.condition, a.price].filter(Boolean).join(" · ") : a.pay,
				isSample: l.is_sample,
				canFlag: false,
			};
		}),
		...((halls.data ?? []) as { id: string; name: string; is_sample: boolean; created_at: string; offerings: { attributes: Record<string, unknown> | null }[] }[]).map((h): BoardCard => {
			const capacity = Number(h.offerings[0]?.attributes?.capacity);
			return {
				...base,
				key: `hall:${h.id}`,
				type: "hall",
				tag: "Event hall",
				who: h.name,
				at: h.created_at,
				text: "Hall for events in this area",
				detail: `${capacity ? `Seats up to ${capacity}. ` : ""}Ask KwaraOne chat to book it.`,
				isSample: h.is_sample,
				canFlag: false,
			};
		}),
	].sort((x, y) => new Date(y.at).getTime() - new Date(x.at).getTime());

	if (postsReady && cards.length) {
		const keys = cards.map((c) => c.key);
		const [likes, comments] = await Promise.all([store().likes(keys), store().comments(keys)]);
		for (const c of cards) {
			const mine = likes.filter((l) => l.item_key === c.key);
			c.likes = mine.length;
			c.liked = Boolean(session) && mine.some((l) => l.session === session);
			c.comments = comments.filter((m) => m.item_key === c.key).map((m) => {
				const by = parseAuthor(m.author);
				return { id: m.id, author: by.name, authorArea: by.area, verified: by.verified && !m.is_sample, body: m.body, at: m.created_at, isSample: m.is_sample };
			});
		}
	}
	return { area, areas, cards, postsReady };
}

// ---- actions

const KEY = /^(post:[0-9a-f-]{36}|report:[A-Z]{2}-\d{3,6}|(listing|hall):[0-9a-f-]{36})$/;
function checkKey(key: unknown): string {
	if (typeof key !== "string" || !KEY.test(key)) throw new BoardError("That card can't be found.");
	return key;
}

export async function addPost(input: { area: unknown; kind: unknown; body: unknown }, session: string, who: Identity | null): Promise<{ id: string; area: string; body: string }> {
	if (!who) throw new SignInNeeded();
	const area = await resolveArea(String(input.area ?? ""));
	if (!area) throw new BoardError("Pick an area first.");
	const body = cleanText(input.body, 500);
	const post = await store().addPost({ area, kind: input.kind === "ask" ? "ask" : "share", body, session, author: authorLabel(who) });
	return { id: post.id, area, body };
}

// ---- posting from chat: same rules as the Post button, and the replies are fixed text so they stay clear in Pidgin too.

const PIDGIN = /\b(wetin|abeg|dey|una|wan|fit|na|sef|abi|pikin|don|never|no be|make i|make we|i go|we go|put am|how far)\b/i;
const YES = /^\s*(oya|yes o|yes|yeah|yep|yea|ok|okay|sure|go ahead|do am|post am|post it|post this|abeg post|na so|correct|confirm(ed)?)\b/i;
const NO = /\b(no|don't|dont|wait|change|not)\b/i;

export type ChatPost = { posted: boolean; reply: string; data: Record<string, unknown> };

/**
 * A post asked for in chat ("post on the Tanke board: ..."). Posts at once when the area is one the
 * person named and the text is their own words as typed; otherwise shows the post and asks
 * "Post this?" first, and posts on their yes.
 */
export async function postFromChat(input: { area?: string; text: string; kind?: string }, ctx: { session: string; origin: string; said: string; lastUser: string; lastAssistant: string; identity: Identity | null }): Promise<ChatPost> {
	const pidgin = PIDGIN.test(ctx.lastUser) || PIDGIN.test(input.text) || /Make I post am\?/.test(ctx.lastAssistant);
	const stop = (reply: string, why: string): ChatPost => ({ posted: false, reply, data: { ok: false, posted: false, message: why } });
	const who = ctx.identity;
	if (!who) {
		const signIn = `${ctx.origin}/signin`;
		return stop(
			pidgin
				? `You need sign in first before you fit post for the board, so neighbours go see your name. Sign in here: ${signIn}\nAfter that, send the post again. (Na demo sign-in: no SMS go come.)`
				: `Sign in first to post on the board, so neighbours see your name. Sign in here: ${signIn}\nThen send the post again. (It's a demo sign-in: no SMS is sent.)`,
			"Not signed in. The person has been given the sign-in link.",
		);
	}
	const as = authorLabel(who);
	const said = ` ${normalise(ctx.said)} `;

	// The area must be one the person named themselves, never a guess.
	const area = input.area?.trim() ? await resolveArea(input.area) : null;
	const named = Boolean(area) && (said.includes(` ${normalise(area!)} `) || said.includes(` ${normalise(input.area!)} `));
	if (!area || !named) {
		return stop(
			pidgin ? "Which area board you want make I put am? Like Tanke, Gaa Akanbi or Fate." : "Which area's board should I post it on? For example Tanke, Gaa Akanbi or Fate.",
			"No area named. The person has been asked which area.",
		);
	}

	const shownText = /:\n\n"([\s\S]+)"\n\n(?:Make I post am\? \()?Post this\?/.exec(ctx.lastAssistant)?.[1];
	const yes = YES.test(ctx.lastUser) && !NO.test(ctx.lastUser);
	let body: string;
	try {
		// Also refuse when the message asking for the post carries a contact detail, even if it was left out of the text passed in.
		if (CONTACT.test(ctx.lastUser)) throw new BoardError("contact");
		// A yes to "Post this?" posts exactly the words that were shown, whatever text comes in this time.
		body = cleanText((yes && shownText) || input.text, 500);
	} catch (err) {
		if (!(err instanceof BoardError)) throw err;
		const contact = CONTACT.test(String(input.text)) || CONTACT.test(ctx.lastUser);
		return stop(
			contact
				? pidgin
					? "I no fit post am. Phone number, email, link or handle no dey allowed for the board, and private message no dey. Send am again without am, I go post am."
					: "I can't post that. Board posts can't include phone numbers, emails, links or handles, and the board has no private messages. Send it again without them and I'll post it."
				: pidgin
					? "The post too short or too long. Tell me wetin you want make I put for the board (3 to 500 letters)."
					: "That post is too short or too long. Tell me what you want on the board (3 to 500 characters).",
			contact ? "Refused: contact details are not allowed on the board." : err.message,
		);
	}

	// Clear = their own words exactly as typed, coming after they asked for the board ("post on the Tanke board: ..."),
	// more than a couple of words, and not the request itself or only a topic ("something about the road"). Anything else is shown first.
	const text = normalise(body);
	const at = said.indexOf(` ${text} `);
	const clear = text.split(" ").length >= 3 && at >= 0 && !/\bboard\b/.test(text) && /\bboard\b/.test(said.slice(0, at + 1)) && !/ about( the)? $/.test(said.slice(0, at + 1));
	const shown = Boolean(shownText) && normalise(shownText!) === text;
	if (!clear && !(shown && yes)) {
		return stop(
			pidgin
				? `Na this one I go put for ${area} board as "${as}":\n\n"${body}"\n\nMake I post am? (Post this?)`
				: `Here is the post for the ${area} board, shown as "${as}":\n\n"${body}"\n\nPost this?`,
			"Not posted yet. The person has been shown the post and asked to confirm. When they say yes, call post_to_board again with the same area and text.",
		);
	}

	const link = `${ctx.origin}/board?area=${encodeURIComponent(area)}`;
	try {
		// The same words already on this board (a repeated "yes", a retry): point to that post instead of posting twice.
		const twin = (await store().posts(area)).find((p) => normalise(p.body) === text);
		if (twin) {
			const twinLink = `${link}&post=${twin.id}`;
			return {
				posted: false,
				reply: pidgin ? `That post don dey for ${area} board already, so I no post am again. See am here: ${twinLink}` : `That post is already on the ${area} board, so I haven't posted it again. See it here: ${twinLink}`,
				data: { ok: true, posted: false, area, link: twinLink, message: "Already on the board." },
			};
		}
		const kind = input.kind === "ask" || (input.kind !== "share" && body.endsWith("?")) ? "ask" : "share";
		const post = await addPost({ area, kind, body }, ctx.session, who);
		const postLink = `${link}&post=${post.id}`;
		return {
			posted: true,
			reply: pidgin
				? `I don put am for ${area} board as "${as}":\n\n"${body}"\n\nSee am here: ${postLink}\nAnybody fit flag post make ward officer check am. Private message no dey for the board.`
				: `Posted on the ${area} board as "${as}":\n\n"${body}"\n\nSee it here: ${postLink}\nAnyone can flag a post for a ward officer to review. The board has no private messages.`,
			data: { ok: true, posted: true, area, link: postLink },
		};
	} catch (err) {
		if (!tablesMissing(err)) throw err;
		return stop(
			pidgin ? `Posting for the board never dey on yet. You fit still read the board here: ${link}` : `Posting to the board isn't switched on yet. You can still read the board here: ${link}`,
			"Board posts are not switched on yet.",
		);
	}
}

export async function likeCard(key: unknown, session: string): Promise<void> {
	await store().like(checkKey(key), session);
}

export async function addComment(key: unknown, body: unknown, session: string, who: Identity | null): Promise<void> {
	if (!who) throw new SignInNeeded();
	const itemKey = checkKey(key);
	if (itemKey.startsWith("post:") && !(await store().hasPost(itemKey.slice(5)))) throw new BoardError("That post is no longer on the board.");
	await store().addComment({ item_key: itemKey, body: cleanText(body, 300), session, author: authorLabel(who) });
}

/** Hides a post from everyone until an officer reviews it. */
export async function flagPost(key: unknown): Promise<void> {
	const itemKey = checkKey(key);
	if (!itemKey.startsWith("post:")) throw new BoardError("Only residents' posts can be flagged here.");
	await store().flag(itemKey.slice(5));
}

export async function flaggedPosts(): Promise<FlaggedPost[]> {
	try {
		return (await store().flagged()).map((p) => ({ id: p.id, area: p.area, kind: p.kind, author: p.author, body: p.body, flaggedAt: p.flagged_at, createdAt: p.created_at }));
	} catch (err) {
		if (tablesMissing(err)) return [];
		throw err;
	}
}

/** An officer's decision on a flagged post: back on the board, or kept off it (the row stays). */
export async function reviewPost(id: unknown, decision: unknown, office: string): Promise<boolean> {
	if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id)) throw new BoardError("That post can't be found.");
	return store().review(id, decision === "restore" ? "visible" : "removed", office);
}

/** A short count of what's on an area's board, for the chat agent. */
export async function boardSummary(areaText: string, origin: string): Promise<Record<string, unknown>> {
	const area = await resolveArea(areaText);
	if (!area) return { ok: true, found: false, message: "Ask which area of Ilorin they mean, then call again with it." };
	const feed = await getFeed(area, null);
	const count = (types: BoardCard["type"][]) => feed.cards.filter((c) => types.includes(c.type)).length;
	return {
		ok: true,
		found: true,
		area,
		link: `${origin}/board?area=${encodeURIComponent(area)}`,
		counts: { resident_posts: count(["post"]), open_reports: count(["report"]), fixed_reports: count(["fix"]), for_sale: count(["buysell"]), jobs: count(["job"]), weekend_gigs: count(["gig"]), event_halls: count(["hall"]) },
		latest: feed.cards.slice(0, 3).map((c) => ({ kind: c.tag, text: c.text, sample: c.isSample })),
		message:
			"Say in one or two short sentences what is on this area's board (the counts, and one or two of the latest items; say which are sample), then give the link. To post for them, call post_to_board with the area and their exact words. Liking, commenting and flagging happen on the board page. The board has no private messages and no phone numbers; never offer to connect people.",
	};
}
