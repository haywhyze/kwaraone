// The job registry. A job is a config entry here plus seed rows in Supabase.
// shape: how the job works once live. 'soon' = recognised, replies "coming soon" and logs demand.
// plannedShape: the shape it will take when built (from the build plan).

// "miniapp": a live job done inside KwaraOne through its mini app (lib/miniapps.ts) and its own tools.
export type JobShape = "lookup" | "post" | "ask" | "miniapp" | "soon";

export type JobGroup = "civic" | "health" | "money" | "work" | "around" | "home" | "farming" | "education";

export type JobField = { key: string; label: string; required: boolean };

export type Job = {
	id: string;
	shape: JobShape;
	plannedShape: Exclude<JobShape, "soon">;
	group: JobGroup;
	title: string;
	description: string;
	examples: string[];
	fields?: JobField[];
	/** One of the 18 jobs in the build plan (5 must work, 13 stretch). The rest are roadmap only. */
	planned?: "must" | "stretch";
};

export const GROUPS: { id: JobGroup; title: string }[] = [
	{ id: "civic", title: "Civic and government" },
	{ id: "around", title: "Getting around" },
	{ id: "money", title: "Money and trade" },
	{ id: "farming", title: "Farming" },
	{ id: "health", title: "Health" },
	{ id: "work", title: "Work and services" },
	{ id: "home", title: "Home and community" },
	{ id: "education", title: "Education" },
];

export const JOBS: Job[] = [
	// ---- The 18 from the build plan ----
	{
		id: "report",
		shape: "post",
		plannedShape: "post",
		group: "civic",
		planned: "must",
		title: "Report a problem",
		description:
			"Report a public problem (broken road, burst pipe, blocked drain, faulty streetlight, refuse). The agent files it, routes it to the right officer, follows up and tells you when it's fixed.",
		examples: [
			"There's a big pothole on Tanke road near the junction",
			"Pipe don burst for Gaa Akanbi since Monday, water dey waste",
			"Streetlight no dey work for Fate road for one week",
		],
		fields: [
			{ key: "description", label: "What's wrong", required: true },
			{ key: "area", label: "Area", required: true },
			{ key: "landmark", label: "Nearest landmark", required: false },
		],
	},
	{
		id: "fares",
		shape: "lookup",
		plannedShape: "lookup",
		group: "around",
		planned: "must",
		title: "Plan a trip in Ilorin",
		description: "Shared cabs, keke, bikes and walking routes with mapped fares and charter options.",
		examples: [
			"How much is keke from Tanke to Post Office?",
			"Post Office to Tanke",
			"How I go reach Unilorin from Offa Garage?",
		],
	},
	{
		id: "prices",
		shape: "lookup",
		plannedShape: "lookup",
		group: "money",
		planned: "must",
		title: "Food prices",
		description: "Current food prices at Ilorin markets such as Oja Oba and Ipata, with the date each price was checked.",
		examples: [
			"Wetin be price of rice?",
			"How much is a basket of tomatoes at Ipata market?",
			"Garri don cost reach how much for Oja Oba?",
		],
	},
	{
		id: "harvest",
		shape: "post",
		plannedShape: "post",
		group: "farming",
		planned: "must",
		title: "Sell or find a harvest",
		description: "Farmers list a harvest for sale; buyers find produce by crop and area.",
		examples: [
			"I get 20 bags of maize to sell for Share",
			"Who dey sell yam tubers near Ilorin?",
			"I want to list 5 baskets of tomatoes at Oke-Oyi",
		],
		fields: [
			{ key: "crop", label: "Crop", required: true },
			{ key: "quantity", label: "Quantity (a number)", required: true },
			{ key: "unit", label: "Unit (bags, tonnes, tubers...)", required: true },
			{ key: "area", label: "Area or town", required: true },
			{ key: "price", label: "Price per unit in naira", required: false },
			{ key: "contact_name", label: "Contact name", required: true },
			{ key: "phone", label: "Phone number, only if they typed it", required: false },
		],
	},
	{
		id: "howto",
		shape: "ask",
		plannedShape: "ask",
		group: "civic",
		planned: "must",
		title: "Government how-tos",
		description:
			"Step-by-step guides for government services: NIN, driver's licence, business name registration, birth registration, passport, voter card (PVC) portal, Kwara State tax and tax ID. Each answer cites the official page.",
		examples: [
			"How do I get my NIN?",
			"Wetin I need to renew my driver's licence?",
			"How I go register business name for CAC?",
		],
	},
	{
		id: "reps",
		shape: "lookup",
		plannedShape: "lookup",
		group: "civic",
		planned: "stretch",
		title: "Reach your representatives",
		description:
			"Find the senator and House of Representatives member for an Ilorin local government or area, and draft a polite message to copy (KwaraOne never sends it). No State Assembly list yet. Call lookup with job reps, their words as query and the area or local government if they gave one.",
		examples: [
			"Who is my senator for Kwara Central?",
			"Help me write to my state assembly member about our road",
			"Who be the rep for Ilorin West?",
		],
	},
	{
		id: "pharmacy",
		shape: "lookup",
		plannedShape: "lookup",
		group: "health",
		planned: "stretch",
		title: "Pharmacy or clinic finder",
		description:
			"Find the nearest pharmacies, clinics and hospitals to an area in Ilorin, from OpenStreetMap, with distance in km. Call lookup with job pharmacy, their words as query and the area if they gave one.",
		examples: [
			"Where is the nearest pharmacy to Tanke?",
			"Any clinic dey open near Sango?",
			"Find a hospital near Fate road",
		],
	},
	{
		id: "artisan",
		shape: "miniapp",
		plannedShape: "lookup",
		group: "work",
		planned: "stretch",
		title: "Find an artisan",
		description: "Find a plumber, electrician, mechanic, tailor, carpenter, AC repairer or vulcaniser near you, request a job, get a quote, accept it and review the work.",
		examples: [
			"I need a plumber in Adewole",
			"Where I fit see better mechanic for Gambari?",
			"Find an electrician near Basin",
		],
	},
	{
		id: "tracker",
		shape: "lookup",
		plannedShape: "lookup",
		group: "civic",
		planned: "stretch",
		title: "Public report tracker",
		description: "Counts of reported problems per local government (Ilorin West, East, South): open vs fixed, days open, top categories, this week.",
		examples: [
			"How many reports for Ilorin South this week?",
			"What problems have been reported in Ilorin West?",
			"How many reports don fix for Ilorin East?",
		],
	},
	{
		id: "letter",
		shape: "ask",
		plannedShape: "ask",
		group: "civic",
		planned: "stretch",
		title: "Explain a government letter",
		description:
			"Explains a government letter or notice from a photo: who sent it, what it says, what to do, and the deadline and cost as printed. It works from a photo only, not from this chat's tools: tell the person to tap the paperclip beside the message box, choose “Explain a photo of a letter instead”, then select a clear photo of the whole letter. Don't call a tool for that. A reply of yours that starts with \"From:\" after \"Photo of a letter\" is that explanation: answer follow-up questions from it only, never add a link, account or phone number, and remind them to check with the office named on the letter before they pay or sign anything.",
		examples: [
			"Can you explain this letter from KWIRS?",
			"I get notice from council, wetin e mean?",
			"What does this demolition notice say?",
		],
	},
	{
		id: "offices",
		shape: "lookup",
		plannedShape: "lookup",
		group: "civic",
		planned: "stretch",
		title: "Government offices and emergency numbers",
		description:
			"Find a government office in Ilorin (land, tax, passport, road safety, police, courts, NYSC, JAMB and more) from OpenStreetMap, with the how-to guide where one exists, plus the official emergency number 112. No office phone numbers or hours.",
		examples: [
			"Where I go do my NIN for Ilorin?",
			"Fire service number",
			"Which office handle land matter?",
		],
	},
	{
		id: "buysell",
		shape: "post",
		plannedShape: "post",
		group: "money",
		planned: "stretch",
		title: "Buy and sell",
		description: "List an item for sale or find something to buy locally.",
		examples: [
			"I wan sell my fridge for Tanke",
			"Who dey sell used phone?",
			"Looking for a cheap generator around Ipata",
		],
		fields: [
			{ key: "item", label: "Item", required: true },
			{ key: "condition", label: "Condition", required: false },
			{ key: "area", label: "Area", required: true },
			{ key: "price", label: "Price", required: false },
			{ key: "contact_name", label: "Contact name", required: true },
		],
	},
	{
		id: "jobs",
		shape: "post",
		plannedShape: "post",
		group: "work",
		planned: "stretch",
		title: "Job board",
		description: "Employers post a job; job seekers find work near them.",
		examples: [
			"Any work for Ilorin?",
			"I need sales girl for my shop for Taiwo",
			"Any driver job for Tanke?",
		],
		fields: [
			{ key: "title", label: "Job title", required: true },
			{ key: "employer", label: "Employer", required: true },
			{ key: "area", label: "Area", required: true },
			{ key: "pay", label: "Pay", required: false },
			{ key: "how_to_apply", label: "How to apply", required: true },
		],
	},
	{
		id: "motorpark",
		shape: "lookup",
		plannedShape: "lookup",
		group: "around",
		planned: "stretch",
		title: "Motor park departures",
		description:
			"Which Ilorin motor park has buses or cars to another town, the usual departure times and the fare range per seat. No ticket sales. Call lookup with job motorpark, their words as query, the town in to and the park in area if they named one.",
		examples: [
			"What time does the first bus leave for Lagos from Offa Garage?",
			"Bus to Abuja from Ilorin, how much?",
			"Which park I go take motor to Ogbomosho?",
		],
	},
	{
		id: "fuel",
		shape: "lookup",
		plannedShape: "lookup",
		group: "around",
		title: "Filling station finder",
		description:
			"Find the nearest filling stations (petrol, fuel) to an area in Ilorin, from OpenStreetMap, with distance in km. KwaraOne can't see whether a station has fuel or its pump price today. Call lookup with job fuel, their words as query and the area if they gave one.",
		examples: ["Filling station near Unity", "Where I fit buy fuel for Fate?", "Petrol station close to Tanke"],
	},
	{
		id: "farmtips",
		shape: "ask",
		plannedShape: "ask",
		group: "farming",
		planned: "stretch",
		title: "Farming tips",
		description:
			"Extension advice from official pages (NAERLS, FAO): when to plant maize, storing maize grain, storing yam. Call ask_guide with job farmtips and their question as topic.",
		examples: [
			"When should I plant maize in Kwara?",
			"How I go take control armyworm for my farm?",
			"How much fertiliser for one hectare of rice?",
		],
	},
	{
		id: "rent",
		shape: "post",
		plannedShape: "post",
		group: "home",
		planned: "stretch",
		title: "Find a place to rent",
		description: "Find a room, flat or shop to rent, or list one.",
		examples: [
			"I need self-contain for Tanke",
			"House to rent for Fate under 300k",
			"I want to list a shop for rent at Ipata",
		],
		fields: [
			{ key: "rooms", label: "Rooms", required: true },
			{ key: "area", label: "Area", required: true },
			{ key: "yearly_rent", label: "Yearly rent", required: true },
			{ key: "agent_fee", label: "Agent fee", required: false },
			{ key: "contact_name", label: "Contact name", required: true },
		],
	},
	{
		id: "exams",
		shape: "ask",
		plannedShape: "ask",
		group: "education",
		planned: "stretch",
		title: "WAEC and JAMB practice",
		description:
			"Practice questions written for KwaraOne in English, Mathematics, Biology, Chemistry and Economics, each with the answer and a short explanation. Not official WAEC or JAMB questions and not past papers. Call ask_guide with job exams and their words as topic.",
		examples: [
			"Give me JAMB maths practice questions",
			"I wan practise WAEC English",
			"Test me on biology for WAEC",
		],
	},
	{
		id: "tutor",
		shape: "lookup",
		plannedShape: "lookup",
		group: "education",
		planned: "stretch",
		title: "Find a lesson teacher",
		description:
			"Find a lesson teacher (Maths, English, Physics, Chemistry, Yoruba; JSS, SSS, WAEC prep) near an area and book weekly lessons; the parent follows notes and homework. Use the mini-app tools find_teacher and book_lesson, not lookup.",
		examples: [
			"I need maths lesson teacher for SS2 for Adewole, Tuesday and Thursday evening",
			"Who fit teach my pikin physics for house?",
			"Find an English teacher for JSS2 near Tanke",
		],
	},

	// ---- Roadmap: coming soon (38) ----
	// Civic and government
	{
		id: "pension",
		shape: "ask",
		plannedShape: "ask",
		group: "civic",
		title: "Pension help",
		description:
			"Pension help from official pages: opening and tracking a Retirement Savings Account (RSA), claiming retirement benefits, benefits when a contributor dies, and where PenCom's Ilorin office is. The Kwara State pension board's own pages could not be read, and the guide says so. KwaraOne can't see whether a pension was paid. Call ask_guide with job pension and the person's own words as topic.",
		examples: ["How do I claim my pension in Kwara?", "My papa pension never come, wetin we go do?", "Where is the pension board office?"],
	},
	{
		id: "tax",
		shape: "ask",
		plannedShape: "ask",
		group: "civic",
		title: "Tax help for KWIRS forms",
		description:
			"Tax help from kwirs.com: filing annual returns, which KWIRS service is for what, Tax ID (TIN), confirming a tax clearance certificate, which taxes the state collects, and KWIRS offices. Call ask_guide with job tax and the person's own words as topic. Use this, not howto, for KWIRS forms, returns, tax clearance and tax offices.",
		examples: ["How do I file my annual tax return with KWIRS?", "Wetin be tax clearance and how I go get am?", "Help me fill this KWIRS form"],
	},
	{
		id: "landdocs",
		shape: "ask",
		plannedShape: "lookup",
		group: "civic",
		title: "Land document status",
		description:
			"How to check a C of O or land title in Kwara. There is no status lookup: KwaraOne can't see any land file and never states or guesses a status. Call ask_guide with job landdocs and the person's own words as topic; the guide says what official pages do and don't show.",
		examples: ["Check the status of my C of O", "My land papers don ready?", "How long does a land search take in Ilorin?"],
	},
	{
		id: "voterreg",
		shape: "ask",
		plannedShape: "ask",
		group: "civic",
		title: "Voter registration",
		description:
			"Voter registration, PVC collection and election-day voting procedure, from INEC's official pages only. Procedure only: nothing about parties or candidates. Call ask_guide with job voterreg and the person's own words as topic. Use this, not howto, for registering to vote, PVC and how voting works.",
		examples: ["Where can I register to vote in Ilorin?", "How I go collect my PVC?", "I lost my voter's card, what do I do?"],
	},
	// Health
	{
		id: "clinicbook",
		shape: "miniapp",
		plannedShape: "post",
		group: "health",
		title: "Book a clinic visit",
		description:
			"Book, move or cancel an appointment at a sample clinic in Ilorin (mini app 'clinic'): free weekly slots by area and day. No medical advice; anything urgent gets the nearest hospital and 112.",
		examples: ["I wan book clinic for Tanke tomorrow morning", "Move my appointment to Friday", "Cancel my clinic appointment"],
	},
	{
		id: "healthcheck",
		shape: "lookup",
		plannedShape: "ask",
		group: "health",
		title: "Health check",
		description:
			"Someone says how they or another person feels and is told where to go: danger signs get 'call 112 now' and the nearest hospital; anything else gets 'see a clinic' with nearby clinics and a pharmacy. Sorting only: never a diagnosis, a medicine or a dose. Use the health_check tool.",
		examples: ["I have fever and headache, where should I go?", "My pikin belle dey pain am", "My chest dey pain me and I no fit breathe well"],
	},
	{
		id: "blooddonors",
		shape: "ask",
		plannedShape: "ask",
		group: "health",
		title: "Blood donation guide",
		description:
			"Who can donate blood, what happens when you donate and when you must wait, from the National Blood Service Agency and WHO pages. A guide only: KwaraOne can't find donors or blood. Always call ask_guide with job blooddonors and the person's own words as topic, also when they need blood or a donor (the tool gives the reply); never mention 112 or any other phone number.",
		examples: ["I wan donate blood", "Can I donate blood after a tattoo?", "How often can I give blood?"],
	},
	{
		id: "medprices",
		shape: "soon",
		plannedShape: "lookup",
		group: "health",
		title: "Medicine prices",
		description: "Compare medicine prices at local pharmacies.",
		examples: ["How much is Coartem now?", "Wetin be price of paracetamol?", "Where can I buy insulin cheap?"],
	},
	{
		id: "vaccines",
		shape: "soon",
		plannedShape: "post",
		group: "health",
		title: "Baby vaccination reminders",
		description: "Reminders for your baby's vaccination schedule.",
		examples: ["Remind me when my baby's next vaccine is due", "Which injection my pikin suppose take for 6 weeks?", "Where can I vaccinate my baby?"],
	},
	{
		id: "antenatal",
		shape: "soon",
		plannedShape: "post",
		group: "health",
		title: "Pregnancy check-ups",
		description: "Antenatal visit reminders and where to go.",
		examples: ["Where can I register for antenatal?", "Remind me of my next antenatal visit", "I dey pregnant, which clinic I go use?"],
	},
	// Money and trade
	{
		id: "ledger",
		shape: "soon",
		plannedShape: "post",
		group: "money",
		title: "Trader ledger by voice",
		description: "Keep a simple record of sales and debts by voice.",
		examples: ["Record that Mama Bisi owes me 3000", "Write am say I sell 10 bags today", "How much did I sell this week?"],
	},
	{
		id: "power",
		shape: "ask",
		plannedShape: "ask",
		group: "home",
		title: "Electricity help",
		description:
			"How to report a power outage or fault to IBEDC, buy a prepaid token and complain about an electricity bill, from official IBEDC and NERC pages. A guide only: KwaraOne can't buy tokens, see outages or contact IBEDC. Call ask_guide with job power and the person's own words as topic. When someone tells you their light has been off in a named area (an outage, a transformer, a streetlight) without asking a question, that is a report: call file_report with category power first, never ask_guide instead. A line on how to tell IBEDC is added after your reply automatically, so don't write IBEDC contacts yourself in that reply. When they ask a question (who do I tell about light, how do I buy a token, my bill is too high), call ask_guide with job power, then offer to file a power report if their light is off.",
		examples: ["How I go buy light token?", "Light don go since yesterday, who I go tell?", "My light bill is too high"],
	},
	{
		id: "token",
		shape: "soon",
		plannedShape: "post",
		group: "money",
		title: "Electricity token and airtime",
		description: "Buy prepaid electricity tokens and airtime inside KwaraOne (not built yet). For how to buy an IBEDC token today, use ask_guide with job power instead.",
		examples: ["I wan buy light token", "Buy me 1000 naira MTN airtime", "Recharge my prepaid meter"],
	},
	{
		id: "ajo",
		shape: "soon",
		plannedShape: "post",
		group: "money",
		title: "Ajo and esusu tracker",
		description: "Track contributions in an ajo or esusu savings group.",
		examples: ["Track our ajo contributions", "Who never pay esusu this month?", "Start an ajo group for 10 people"],
	},
	{
		id: "microloan",
		shape: "soon",
		plannedShape: "ask",
		group: "money",
		title: "Microloan readiness",
		description: "Check what you need to qualify for a small business loan.",
		examples: ["Can I get a small loan for my shop?", "Wetin I need to collect loan?", "Which microfinance bank dey Ilorin?"],
	},
	{
		id: "poscharges",
		shape: "soon",
		plannedShape: "lookup",
		group: "money",
		title: "POS and transfer charges",
		description: "Usual POS withdrawal and transfer charges.",
		examples: ["How much do POS agents charge for 10k?", "Transfer charge for 50k na how much?", "Why POS charge too high?"],
	},
	// Work and services
	{
		id: "artisanreview",
		shape: "miniapp",
		plannedShape: "post",
		group: "work",
		title: "Review an artisan",
		description:
			"Rate an artisan after a finished job (mini app 'artisan', tool review): 1 to 5 stars and a short text. Only someone whose job was booked through KwaraOne and marked done can review. Artisans show their average and number of reviews (find_artisan); reviewers stay anonymous.",
		examples: ["I want to review my plumber", "That mechanic do bad work, I wan report am", "Rate the tailor in Gambari"],
	},
	{
		id: "gigs",
		shape: "lookup",
		plannedShape: "lookup",
		group: "work",
		title: "Weekend gigs for students",
		description:
			"The weekend category of the job board: short daytime Saturday and Sunday work for students (tutoring, events, shop help). Call lookup with job gigs, their words as query and the area if they gave one.",
		examples: ["Any weekend jobs for students?", "I be student, I need small work for Saturday", "Find me event usher gigs"],
	},
	{
		id: "cv",
		shape: "soon",
		plannedShape: "ask",
		group: "work",
		title: "CV by voice",
		description: "Build a CV by talking through your experience.",
		examples: ["Help me write my CV", "I wan make CV but I no sabi type", "Make a CV for a driver job"],
	},
	{
		id: "apprentices",
		shape: "soon",
		plannedShape: "post",
		group: "work",
		title: "Apprentices and masters",
		description: "Connect apprentices with masters to learn a trade.",
		examples: ["I want to learn tailoring", "Who need apprentice for welding?", "Find a master for my son to learn mechanic work"],
	},
	// Getting around
	{
		id: "floodalerts",
		shape: "soon",
		plannedShape: "lookup",
		group: "around",
		title: "Flood and road safety alerts",
		description: "Flood warnings and road safety alerts.",
		examples: ["Is there flood on Asa Dam road?", "Any road wey water don cover?", "Road safety alerts for Ilorin today"],
	},
	{
		id: "lostfound",
		shape: "post",
		plannedShape: "post",
		group: "around",
		title: "Lost and found",
		description:
			"Lost and found posts near an area. Always search first with lookup (query = the item, area = where): someone who lost something may find it in the found posts, and 'Anybody find my phone?' is a search, not a post. Only after showing the results, offer to post a lost or found notice (item, area, date, a first name to ask for). Never ask for or repeat an ID, NIN, BVN, card or account number.",
		examples: ["I lost my wallet for Post Office yesterday", "Anybody find phone for Tanke?", "I find one bag for Challenge"],
		fields: [
			{ key: "kind", label: "Lost or found", required: true },
			{ key: "item", label: "Item", required: true },
			{ key: "area", label: "Area", required: true },
			{ key: "date", label: "Date", required: true },
			{ key: "contact_name", label: "Contact name", required: true },
		],
	},
	{
		id: "traffic",
		shape: "soon",
		plannedShape: "lookup",
		group: "around",
		title: "Live traffic reports",
		description: "Live traffic on main roads.",
		examples: ["How is traffic on Taiwo road now?", "Go-slow dey Unity?", "Best way to Tanke avoiding traffic"],
	},
	{
		id: "rides",
		shape: "soon",
		plannedShape: "post",
		group: "around",
		title: "Shared rides out of state",
		description: "Share a ride or split costs for trips out of Kwara.",
		examples: ["Anyone driving to Lagos on Friday?", "I wan share car go Abuja", "Find a ride to Ibadan this weekend"],
	},
	// Home and community
	{
		id: "hallbooking",
		shape: "miniapp",
		plannedShape: "post",
		group: "home",
		title: "Event hall booking",
		description:
			"Find a sample event hall in Ilorin by number of guests and area, with its size and price range, and ask the hall owner for a date (mini app 'hall': find_hall, request_hall). The owner accepts or declines. No payment through KwaraOne.",
		examples: ["Book an event hall for my wedding", "Which hall fit 300 people for Ilorin?", "How much to rent a hall in GRA?"],
	},
	{
		id: "mosque",
		shape: "lookup",
		plannedShape: "lookup",
		group: "home",
		title: "Mosque, church and hall finder",
		description:
			"Find the nearest mosques, churches and event halls to an area in Ilorin, from OpenStreetMap, with distance in km. No prayer, service or event times and no prices. Call lookup with job mosque, their words as query and the area if they gave one.",
		examples: ["Mosque near Tanke", "Church close to GRA", "Which hall dey near Gaa Akanbi?"],
	},
	{
		id: "waste",
		shape: "soon",
		plannedShape: "lookup",
		group: "home",
		title: "Waste pickup schedule",
		description: "When refuse is collected in your area.",
		examples: ["When do they pick up refuse in Adewole?", "Dirt truck dey come which day?", "Who do I call for waste pickup?"],
	},
	{
		id: "water",
		shape: "soon",
		plannedShape: "lookup",
		group: "home",
		title: "Water supply alerts",
		description: "Water supply schedules and outages.",
		examples: ["When will water come back in Gaa Akanbi?", "Why tap no dey run for our area?", "Water supply schedule for Ilorin"],
	},
	{
		id: "notices",
		shape: "lookup",
		plannedShape: "post",
		group: "home",
		title: "Neighbourhood board",
		description:
			"What is happening in one neighbourhood: residents' posts, reports and fixes, items for sale and jobs for that area, on the board page. Call lookup with job notices and the area as area (or their words as query). To post for them (\"post on the Tanke board: ...\", \"put am for Gaa Akanbi board: ...\"), call post_to_board with the area and their exact words instead; it is not a water, waste or notice alert. Liking, commenting and flagging are on the board page. No private messages or phone numbers.",
		examples: ["What's happening in Tanke?", "Post on the Tanke board: water truck is at the junction now", "Wetin dey happen for Gaa Akanbi?"],
	},
	{
		id: "watch",
		shape: "soon",
		plannedShape: "post",
		group: "home",
		title: "Neighbourhood watch",
		description: "Share security alerts with your neighbourhood.",
		examples: ["Thieves came to our street last night", "Wetin dey happen for our area tonight?", "Join neighbourhood watch for Fate"],
	},
	// Farming
	{
		id: "cropdoctor",
		shape: "soon",
		plannedShape: "ask",
		group: "farming",
		title: "Crop diagnosis from a photo",
		description: "Send a photo of a sick plant and get advice.",
		examples: ["What is wrong with my cassava leaves?", "My maize leaf don turn yellow", "Check this photo of my tomato plant"],
	},
	{
		id: "marketprices",
		shape: "lookup",
		plannedShape: "lookup",
		group: "farming",
		title: "Produce prices by market",
		description:
			"The food prices data market by market: one item compared across Ilorin markets (Oja Oba, Ipata, Mandate, Oja Tuntun), or everything at one market. Call lookup with job marketprices, query = the item or their words, area = the market if they named one.",
		examples: ["Compare yam prices across the markets", "Wetin dem dey sell for Ipata market and how much?", "Show me all the prices at Oja Oba"],
	},
	{
		id: "inputs",
		shape: "soon",
		plannedShape: "lookup",
		group: "farming",
		title: "Fertiliser and seed prices",
		description: "Prices and sellers for fertiliser, seeds and other inputs.",
		examples: ["How much is a bag of NPK now?", "Where I fit buy improved maize seed?", "Urea fertiliser price in Ilorin"],
	},
	{
		id: "livestock",
		shape: "soon",
		plannedShape: "ask",
		group: "farming",
		title: "Sick livestock help",
		description: "Help when goats, poultry or cattle fall sick.",
		examples: ["My chickens are dying, what can I do?", "My goat no dey chop", "Where is the nearest vet?"],
	},
	{
		id: "storage",
		shape: "soon",
		plannedShape: "ask",
		group: "farming",
		title: "Storage tips",
		description: "How to store produce so it doesn't spoil.",
		examples: ["How do I store tomatoes longer?", "Weevil dey spoil my beans", "Best way to store maize after harvest"],
	},
	// Education
	{
		id: "schools",
		shape: "lookup",
		plannedShape: "lookup",
		group: "education",
		title: "School finder",
		description:
			"Find the nearest primary, secondary and tertiary schools to an area in Ilorin, from OpenStreetMap, with distance in km. No fees, ratings, results or admission dates. Call lookup with job schools, their words as query and the area if they gave one.",
		examples: ["Secondary school near Tanke", "Primary school for Sango", "Which school dey near Fate?"],
	},
	{
		id: "schoolfees",
		shape: "soon",
		plannedShape: "lookup",
		group: "education",
		title: "School fees and results",
		description: "Check school fees and results.",
		examples: ["How much is school fees at Government Secondary School?", "Check my WAEC result", "Wetin be fees for Kwara Poly?"],
	},
	{
		id: "scholarships",
		shape: "soon",
		plannedShape: "lookup",
		group: "education",
		title: "Scholarship alerts",
		description: "Scholarships open to Kwara students.",
		examples: ["Any Kwara State scholarship open now?", "I wan apply for scholarship", "Bursary for Kwara students"],
	},
	{
		id: "homework",
		shape: "soon",
		plannedShape: "ask",
		group: "education",
		title: "Homework help in Yoruba",
		description: "Homework help explained in Yoruba.",
		examples: ["Help my son with his maths homework", "Explain fractions in Yoruba", "My pikin homework hard, abeg help"],
	},
	{
		id: "literacy",
		shape: "soon",
		plannedShape: "ask",
		group: "education",
		title: "Adult literacy by voice",
		description: "Learn to read and write, by voice.",
		examples: ["I want to learn how to read", "Teach me to write my name", "Adult class near Tanke?"],
	},
];

export const JOB_IDS = JOBS.map((j) => j.id) as [string, ...string[]];

const byId = new Map(JOBS.map((j) => [j.id, j]));

export function getJob(id: string): Job | undefined {
	return byId.get(id);
}

export function isLive(job: Job): boolean {
	return job.shape !== "soon";
}
