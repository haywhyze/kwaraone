// Health check (job 'healthcheck'): sorting only. It decides one thing from the person's own
// words: do they mention a danger sign (call 112 now) or not (see a clinic). It never names an
// illness, a cause, a medicine or a dose. When unsure it leans to "danger": a wasted trip to a
// hospital is a smaller harm than a missed emergency. No imports, so the test script can load it.

export type TriageLevel = "emergency" | "clinic";
export type Triage = { level: TriageLevel; signs: string[] };

const YOUNG = "(?:baby|babies|newborn|infant|new born|small pikin|months? old|weeks? old|days? old)";
const CHILD = "(?:child|children|pikin|pickin|son|daughter|boy|girl|toddler)";
const HOT = "(?:fever|temperature|body (?:dey |is |too |very )*hot|hot body|body dey burn)";

/** Danger signs in English and Nigerian Pidgin (a few Yoruba words), each with a plain label. */
const DANGER: [RegExp, string][] = [
	[/chest (?:dey |is |de |really |just )*(?:pain|tight|hurt|heavy|press)|pain (?:for|in|inside|on) (?:my |im |him |his |her |the )?chest|chest pain|heart attack|heart dey (?:cut|fail)/i, "chest pain"],
	[/can(?:'|’)?t breathe|cannot breathe|can ?not breathe|no (?:dey |fit |de )+breathe|not breathing|trouble (?:with )?breathing|difficult\w* (?:in |with |to )?breath\w*|hard to breathe|struggl\w+ to breathe|short(?:ness)? of breath|breath\w* (?:dey |is |don )*(?:hard|seize|cut|short|difficult|fast fast)|gasp\w*|chok\w*|breathe well|catch (?:my |im |him |her )?breath|wheez\w*/i, "trouble breathing"],
	[/bleed\w*|blood (?:dey |is |don |just )*(?:comot|come out|coming out|rush|flow|pour|gush|drip)|(?:vomit\w*|cough\w*|spit\w*|piss\w*|urinat\w*|stool\w*|shit\w*) (?:out |up |with )?blood|blood (?:for|in|inside) (?:my |im |him |her |the )?(?:stool|shit|urine|piss|vomit|cough)/i, "bleeding"],
	[/convuls\w*|seizure\w*|epilep\w*|\bfits\b|(?:a|having|had|get|got|has|have) (?:a )?fit\b|\bfitting\b|\bgiri\b|warapa|jerk\w* (?:and|with)|body dey (?:shake|jerk)\b.*(?:eye|foam|stiff)|foam\w* (?:for|from|at) (?:the |im |him |her )?mouth/i, "fits"],
	[/unconscious|unresponsive|faint\w*|collaps\w*|slump\w*|pass(?:ed|ing)? out|black(?:ed)? out|no (?:dey |fit |de )+(?:wake|respond|open (?:im |him |her )?eye)|not waking|won(?:'|’)?t wake|can(?:'|’)?t wake|not responding/i, "fainting or not waking up"],
	[/\bstroke\b|(?:face|mouth) (?:dey |is |don |has )*(?:bend|bent|droop\w*|twist\w*|shift\w*)|one side (?:of (?:my |im |him |her |the )?(?:body|face) )?(?:dey |is |don )*(?:weak|numb|dead|no dey move)|can(?:'|’)?t (?:speak|talk)|no fit (?:talk|speak)|slurr\w*|sudden(?:ly)? (?:weak|numb|blind|confus)/i, "signs of a stroke"],
	[new RegExp(`${YOUNG}.{0,60}${HOT}|${HOT}.{0,60}${YOUNG}`, "i"), "fever in a baby"],
	[new RegExp(`${CHILD}.{0,60}(?:very |high |serious |too much |strong )${HOT}|(?:very high|high|serious|strong) ${HOT}.{0,60}${CHILD}|${CHILD}.{0,60}${HOT}.{0,30}(?:well well|too much|no dey (?:go|come) down|not coming down|since \\w+ days)`, "i"), "very high fever in a child"],
	[/stiff neck|neck (?:dey |is )*stiff|worst headache|confus\w*|no dey (?:know|recognise|recognize) (?:person|people|me)|talking (?:nonsense|out of sense)|very (?:drowsy|sleepy and)|(?:baby|pikin|child)\b.{0,40}no (?:dey |fit )+(?:suck|eat|drink|cry)/i, "confusion, stiff neck or a child who won't feed"],
	[/labou?r\b|water (?:don |has |just )*(?:break|broke|burst)|pregnan\w*.{0,60}(?:pain|swell|swollen|headache|no dey move|not moving|dizz)|(?:belle woman|get belle).{0,60}(?:pain|swell|headache)/i, "pregnancy danger sign or labour"],
	[/poison\w*|overdose\w*|(?:swallow\w*|drink|drank|drunk|chop|ate|eat) (?:\w+ ){0,3}(?:kerosene|bleach|sniper|otapiapia|rat poison|chemical|battery|acid|petrol|insecticide)|too (?:much|many) (?:drug|medicine|tablet|pill)s?|snake ?bite|snake (?:don |has )?(?:bite|bit)|bitten by|scorpion/i, "poisoning, overdose or a bite"],
	[/accident|electric(?:al)? shock|electrocut\w*|drown\w*|head injur\w*|hit (?:my |im |him |his |her )?head|(?:bad|serious|deep|big)(?:ly)? (?:burn|wound|cut|injur)\w*|burn\w*.{0,30}(?:face|whole|all over|big|serious)|bone (?:don |has )?(?:break|broke)|broken (?:bone|leg|arm|hand)|stab\w*|gun ?shot|shot (?:for|in)|fell from/i, "serious injury"],
	[/kill (?:my|him|her)self|suicid\w*|end my life|(?:want|wan) (?:to )?die|harm myself|hurt myself/i, "thoughts of self-harm"],
	[/(?:face|lips?|tongue|throat) (?:dey |is |are |don )*swell\w*|swollen (?:face|lips?|tongue|throat)|throat (?:dey |is )*(?:close|closing|block\w*)/i, "swelling of the face or throat"],
	[/(?:vomit\w*|stool\w*|purg\w*|diarrh\w*).{0,40}(?:non ?stop|no dey stop|won(?:'|’)?t stop|everything|all day|since \w+ days?)|eyes? (?:don |have |has )?s[ui]nk|very weak.{0,40}no fit (?:stand|waka|get up)|can(?:'|’)?t (?:stand|get up|walk)|no fit (?:stand|get up)|severe (?:pain|headache|belle pain|stomach)|pain (?:dey |is )?(?:too much|unbearable|kill)|dying|emergency|urgent/i, "severe illness"],
];

export function triage(text: string): Triage {
	const signs = DANGER.filter(([re]) => re.test(text)).map(([, label]) => label);
	return { level: signs.length ? "emergency" : "clinic", signs };
}

/** True when the message reads as Nigerian Pidgin, so the reply leads with Pidgin. */
export function looksPidgin(text: string): boolean {
	return /\b(dey|wetin|abeg|pikin|pickin|belle|no fit|na|don|wey|wan|abi|sef|comot|waka|oga|una|wahala)\b/i.test(text);
}

export const DISCLAIMER_EN = "KwaraOne is not a doctor. I can't tell you what is wrong, and I never suggest a medicine or a dose. I only help you get to care.";
export const DISCLAIMER_PCM = "KwaraOne no be doctor. I no fit tell you wetin dey do you, and I no dey recommend any medicine or dose. Na only to help you reach care.";
export const WATCH_EN = "Call 112 now if you notice chest pain, trouble breathing, heavy bleeding, fits, fainting, or a baby with a very high fever.";
export const WATCH_PCM = "Call 112 now now if chest dey pain, breath dey hard, blood dey rush, fits start, person faint, or baby body hot well well.";
