import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// WAEC and JAMB practice (job 'exams'). Every question here was written for KwaraOne: none is
// copied or adapted from a WAEC, NECO or JAMB paper, and no reply may call them past questions.
// They live in code, not the database: they are our own content, not data about the world, so they
// carry a fixed "practice" line instead of a source and date.

export type ExamResult = { data: Record<string, unknown>; usedSample: boolean };

type Question = { q: string; options: [string, string, string, string]; answer: "A" | "B" | "C" | "D"; why: string };

export const PRACTICE_LINE =
	"Practice questions written for KwaraOne. They are not official WAEC or JAMB questions and are not from past papers.";

const SUBJECTS: { subject: string; names: string[]; questions: Question[] }[] = [
	{
		subject: "English",
		names: ["english", "use of english", "english language", "oyinbo", "grammar", "lexis"],
		questions: [
			{
				q: 'Choose the word nearest in meaning to "reluctant".',
				options: ["eager", "unwilling", "careless", "grateful"],
				answer: "B",
				why: "A reluctant person does not want to do something, which is what unwilling means.",
			},
			{
				q: 'Fill the gap: "Neither the teacher nor the students ___ in the hall when the bell rang."',
				options: ["was", "were", "is", "has been"],
				answer: "B",
				why: 'With "neither ... nor", the verb agrees with the nearer subject. "Students" is plural and the sentence is in the past, so "were".',
			},
			{
				q: 'Choose the word opposite in meaning to "scarce".',
				options: ["rare", "costly", "plentiful", "small"],
				answer: "C",
				why: "Scarce means hard to find or in short supply; plentiful means there is a lot of it.",
			},
			{
				q: 'In "The meeting was put off till Friday", the phrase "put off" means',
				options: ["cancelled", "postponed", "ended", "started"],
				answer: "B",
				why: 'To put something off is to move it to a later time. It still holds, so it is not cancelled.',
			},
		],
	},
	{
		subject: "Mathematics",
		names: ["mathematics", "maths", "math", "further maths", "calculation", "algebra", "arithmetic"],
		questions: [
			{
				q: "Solve for x: 3x − 7 = 11.",
				options: ["3", "4", "6", "18"],
				answer: "C",
				why: "Add 7 to both sides to get 3x = 18, then divide by 3: x = 6.",
			},
			{
				q: "Simplify 2/3 + 1/4.",
				options: ["3/7", "5/12", "3/12", "11/12"],
				answer: "D",
				why: "Use the common denominator 12: 8/12 + 3/12 = 11/12.",
			},
			{
				q: "A trader buys a bag for ₦8,000 and sells it for ₦10,000. What is the percentage profit?",
				options: ["20%", "25%", "80%", "2%"],
				answer: "B",
				why: "Profit is ₦2,000. Percentage profit is profit over cost price: 2,000 ÷ 8,000 × 100 = 25%.",
			},
			{
				q: "Find the mean of 4, 7, 9, 10 and 15.",
				options: ["7", "9", "10", "45"],
				answer: "B",
				why: "The numbers add up to 45, and there are 5 of them: 45 ÷ 5 = 9.",
			},
		],
	},
	{
		subject: "Biology",
		names: ["biology", "bio"],
		questions: [
			{
				q: "In which part of a cell does aerobic respiration release most of the cell's energy?",
				options: ["ribosome", "mitochondrion", "nucleus", "vacuole"],
				answer: "B",
				why: "Mitochondria are where aerobic respiration takes place. Ribosomes make proteins and the nucleus holds the genetic material.",
			},
			{
				q: "Which green pigment in leaves traps light energy for photosynthesis?",
				options: ["haemoglobin", "chlorophyll", "melanin", "keratin"],
				answer: "B",
				why: "Chlorophyll, in the chloroplasts, absorbs light for photosynthesis. Haemoglobin carries oxygen in blood.",
			},
			{
				q: "Which part of the blood helps it to clot at a wound?",
				options: ["red blood cells", "white blood cells", "platelets", "plasma"],
				answer: "C",
				why: "Platelets start clotting. Red cells carry oxygen and white cells fight infection.",
			},
			{
				q: "In the food chain grass → grasshopper → lizard → hawk, the grasshopper is a",
				options: ["producer", "primary consumer", "secondary consumer", "decomposer"],
				answer: "B",
				why: "The grasshopper feeds directly on the producer (grass), which makes it a primary consumer.",
			},
		],
	},
	{
		subject: "Chemistry",
		names: ["chemistry", "chem"],
		questions: [
			{
				q: "An atom has 11 protons and 12 neutrons. What is its mass number?",
				options: ["1", "11", "12", "23"],
				answer: "D",
				why: "Mass number is protons plus neutrons: 11 + 12 = 23.",
			},
			{
				q: "Which of these is a chemical change?",
				options: ["melting of ice", "dissolving salt in water", "rusting of iron", "breaking of glass"],
				answer: "C",
				why: "Rusting forms a new substance (hydrated iron oxide) and is not easily reversed. The others only change form or state.",
			},
			{
				q: "A solution with a pH of 2 is",
				options: ["strongly acidic", "neutral", "weakly alkaline", "strongly alkaline"],
				answer: "A",
				why: "pH 7 is neutral. The further below 7, the more acidic, so pH 2 is strongly acidic.",
			},
			{
				q: "Which method is best for separating sand from a mixture of sand and water?",
				options: ["filtration", "chromatography", "sublimation", "crystallisation"],
				answer: "A",
				why: "Sand does not dissolve, so it stays on the filter paper while the water passes through.",
			},
		],
	},
	{
		subject: "Economics",
		names: ["economics", "econs", "econ", "economic"],
		questions: [
			{
				q: "Other things being equal, when the price of a good rises, the quantity demanded usually",
				options: ["rises", "falls", "stays the same", "doubles"],
				answer: "B",
				why: "This is the law of demand: at a higher price, people buy less of the good.",
			},
			{
				q: "Opportunity cost is best described as",
				options: ["the money spent on a good", "the next best alternative given up", "the total cost of production", "the market price of a good"],
				answer: "B",
				why: "Choosing one thing means giving up another. The value of the best option given up is the opportunity cost.",
			},
			{
				q: "Which of these is a function of money?",
				options: ["medium of exchange", "cause of inflation", "trade by barter", "payment of tax only"],
				answer: "A",
				why: "Money is accepted in exchange for goods and services. It is also a store of value and a unit of account.",
			},
			{
				q: "A market with only one seller of a product that has no close substitute is called",
				options: ["perfect competition", "a monopoly", "an oligopoly", "a monopsony"],
				answer: "B",
				why: "One seller is a monopoly. A monopsony is one buyer, and an oligopoly is a few sellers.",
			},
		],
	},
];

const QUESTIONS_PER_SET = 3;

/** The subject a request names, in English or Pidgin ("I wan practise WAEC maths"). */
export function toSubject(text: string) {
	const t = ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
	let best: { s: (typeof SUBJECTS)[number]; len: number } | null = null;
	for (const s of SUBJECTS) for (const n of s.names) if (t.includes(` ${n} `) && (!best || n.length > best.len)) best = { s, len: n.length };
	return best?.s ?? null;
}

export const SUBJECT_NAMES = SUBJECTS.map((s) => s.subject);

export async function practiceQuestions(topic: string): Promise<ExamResult> {
	const subject = toSubject(topic);
	if (!subject) {
		// A subject we don't have ("physics") is demand; a request with no subject just needs the question back.
		const namesOther = /\b(physics|government|literature|geography|commerce|accounting|agric\w*|crk|irk|irs|civic|yoruba|history|computer)\b/i.test(topic);
		if (namesOther) {
			const { error } = await createSupabaseAdminClient().from("demand").insert({ job: "exams", text: topic.slice(0, 500) });
			if (error) console.error("exams: log demand failed", error.message);
		}
		return {
			data: {
				ok: true,
				found: false,
				subjects_we_have: SUBJECT_NAMES,
				...(namesOther ? { demand_logged: true } : {}),
				say: PRACTICE_LINE,
				message: namesOther
					? "No practice questions for that subject yet. Say so plainly and name the subjects KwaraOne has. Demand is already logged; don't call log_demand. Write no question of your own."
					: "No subject named. Ask which subject they want, naming the subjects KwaraOne has. Write no question of your own.",
			},
			usedSample: false,
		};
	}
	// A different starting question each time, so asking again gives another mix.
	const start = Math.floor(Math.random() * subject.questions.length);
	const set = Array.from({ length: Math.min(QUESTIONS_PER_SET, subject.questions.length) }, (_, i) => subject.questions[(start + i) % subject.questions.length]!);
	return {
		data: {
			ok: true,
			found: true,
			subject: subject.subject,
			questions: set.map((x, i) => ({
				number: i + 1,
				question: x.q,
				options: { A: x.options[0], B: x.options[1], C: x.options[2], D: x.options[3] },
				answer: x.answer,
				explanation: x.why,
			})),
			say: PRACTICE_LINE,
			message:
				'Show the questions numbered 1 to 3, each with its options A to D on separate lines. Then write "Answers" and give each number with its answer letter and the explanation as written. Use only these questions and explanations: write none of your own. Never say a question is from WAEC, JAMB or a past paper, and never name an exam year. End with the say line word for word.',
		},
		usedSample: false,
	};
}
