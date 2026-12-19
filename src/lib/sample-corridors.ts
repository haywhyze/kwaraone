// Explicit demo connections only. Roads alone cannot tell us where operators
// run, stop or collect fares. Sample prices come from the directed road length in fare-model.ts.
export const sampleCorridors: [string, string, "keke" | "cab" | "okada" | "walk"][] = [
	// Pipeline meets University Road at Tipper Garage, before the Tanke detour.
	["Offa Garage", "Tipper Garage", "keke"],
	["Offa Garage", "Tipper Garage", "cab"],
	["Offa Garage", "Tipper Garage", "okada"],
	["Offa Garage", "Tanke", "keke"],
	["Offa Garage", "Tanke", "cab"],
	["Tanke", "Tipper Garage", "keke"],
	["Tipper Garage", "University of Ilorin", "cab"],
	["Tipper Garage", "Oke-Odo", "keke"],
	["Oke-Odo", "University of Ilorin", "cab"],
	["Geri Alimi", "Mandate", "keke"],
	["Soludero Bus Terminal", "Post Office", "walk"],
	["Ilorin Train Station", "Challenge", "walk"],
	["Ilorin Central Mosque", "Oja Oba", "walk"],
	["Kilanko Junction", "Offa Garage", "walk"],
	["Post Office", "Kwara State Polytechnic", "cab"],
	["Sango", "Kwara State Polytechnic", "cab"],
	["Post Office", "Sango", "cab"],
	["Post Office", "Tanke", "cab"],
	["Geri Alimi", "Post Office", "cab"],
	["Geri Alimi", "Sawmill", "cab"],
	["Geri Alimi", "JSS Junction", "cab"],
	["Oko-Olowo Junction", "Adeta", "cab"],
	["Oko-Olowo Junction", "Oja Oba", "cab"],
	["Ganmo Market", "Offa Garage", "cab"],
	["Afon Park", "Offa Garage", "cab"],
	["New Shao Garage", "Oja Oba", "cab"],
	["Old Shao Garage", "Oja Oba", "cab"],
	["Sobi", "Oja Oba", "cab"],
	["Oyun Bridge", "Sango", "cab"],
	["Sobi Hill", "Oja Oba", "cab"],
];

const local: Record<string, string[]> = {
	"Offa Garage": ["CBN Junction", "Gaa Akanbi Roundabout", "Pipeline Junction, Offa Garage Road"],
	"Tanke": ["Tanke Pipeline Junction", "Awolowo Junction", "MFM Junction", "Sanrab", "Chapel Junction", "F Division", "Ajar Street Junction", "Anchormed Hospital Junction", "Flower Garden"],
	"Post Office": ["Ministry of Works and Transport", "NYSC Kwara State Secretariat", "Kwara State Government House", "Kwara State Internal Revenue Service", "GSS Roundabout"],
	"Unity": ["Stadium Road Junction", "Ita Amodu", "Agbooba Taiwo Junction"],
	"Taiwo": ["Kwara State Stadium", "Royals Junction"],
	"Adewole": ["General Hospital Ilorin", "Ita-Amon Junction", "General Roundabout"],
	"Oja Oba": ["Pakata Roundabout", "Omoda Roundabout", "Oja Tuntun", "Surulere Road"],
	"Ipata": ["Gambari Junction", "Balogun Fulani Road"],
	"Sango": ["Kulende Estate Junction"],
	"Maraba": ["Sabo-Oke"],
	"Gaa Akanbi": ["Kwara Furniture Junction"],
	"Fate": ["Kwara Mall"],
};
for (const [hub, stops] of Object.entries(local)) {
	for (const stop of stops) sampleCorridors.push([hub, stop, "cab"]);
}
