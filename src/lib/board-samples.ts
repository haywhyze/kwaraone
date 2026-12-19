// Sample board posts: made-up people, labelled sample. Loaded by supabase/seed/board.sql
// (node scripts/board-sql.ts) and by the in-memory store used for local testing.
export type SamplePost = { area: string; kind: "ask" | "share"; author: string; body: string; hoursAgo: number; likes: number; comments: { author: string; body: string }[] };

export const SAMPLE_POSTS: SamplePost[] = [
	{ area: "Tanke", kind: "ask", author: "Bisi (sample)", body: "Abeg, which day refuse truck dey pass for Tanke Oke-Odo? Our bin don full.", hoursAgo: 3, likes: 4, comments: [{ author: "Tunde (sample)", body: "For our side na Saturday morning dem dey come." }] },
	{ area: "Tanke", kind: "share", author: "Mr Lawal (sample)", body: "Landlords and tenants meeting for our street this Sunday, 4pm, at the primary school field. Everybody is welcome.", hoursAgo: 20, likes: 7, comments: [] },
	{ area: "Fate", kind: "share", author: "Aisha (sample)", body: "The streetlights on our road came back on last night. Thank you to everyone who reported it.", hoursAgo: 6, likes: 9, comments: [{ author: "Kunle (sample)", body: "Na true, I see am too." }] },
	{ area: "Gaa Akanbi", kind: "ask", author: "Sodiq (sample)", body: "Who sabi where dem dey do free eye test this week for Gaa Akanbi side?", hoursAgo: 9, likes: 2, comments: [] },
	{ area: "Sango", kind: "share", author: "Mama Tawa (sample)", body: "Water don dey rush for the public tap near Sango junction since morning. Come fetch before e stop.", hoursAgo: 2, likes: 5, comments: [] },
	{ area: "Unity", kind: "ask", author: "Chidi (sample)", body: "Is the pothole near Unity roundabout fixed yet? I want to know before I pass there with my keke.", hoursAgo: 12, likes: 3, comments: [] },
];
