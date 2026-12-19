// Explicit demo connections only. Roads alone cannot tell us where operators
// run, stop or collect fares. Ranges are per shared seat and always sample.
export const sampleCorridors: [string, string, "keke" | "bus" | "walk", number, number][] = [
	["Tanke", "Tipper Garage", "keke", 200, 300],
	["Tipper Garage", "University of Ilorin", "bus", 300, 500],
	["Tipper Garage", "Oke-Odo", "keke", 200, 300],
	["Oke-Odo", "University of Ilorin", "bus", 200, 300],
	["Geri Alimi", "Mandate", "keke", 200, 300],
	["Soludero Bus Terminal", "Post Office", "walk", 0, 0],
	["Ilorin Train Station", "Challenge", "walk", 0, 0],
	["Ilorin Central Mosque", "Oja Oba", "walk", 0, 0],
	["Kilanko Junction", "Offa Garage", "walk", 0, 0],
	["Post Office", "Kwara State Polytechnic", "bus", 400, 600],
	["Sango", "Kwara State Polytechnic", "bus", 300, 500],
	["Post Office", "Sango", "bus", 400, 500],
	["Post Office", "Tanke", "bus", 400, 500],
	["Geri Alimi", "Post Office", "bus", 400, 600],
	["Geri Alimi", "Sawmill", "bus", 200, 300],
	["Geri Alimi", "JSS Junction", "bus", 300, 400],
	["Oko-Olowo Junction", "Adeta", "bus", 400, 600],
	["Oko-Olowo Junction", "Oja Oba", "bus", 400, 600],
	["Ganmo Market", "Offa Garage", "bus", 300, 500],
	["Afon Park", "Offa Garage", "bus", 300, 400],
	["New Shao Garage", "Oja Oba", "bus", 300, 500],
	["Old Shao Garage", "Oja Oba", "bus", 400, 600],
	["Sobi", "Oja Oba", "bus", 300, 500],
	["Oyun Bridge", "Sango", "bus", 200, 400],
	["Sobi Hill", "Oja Oba", "bus", 300, 500],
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
	for (const stop of stops) sampleCorridors.push([hub, stop, "bus", 200, 400]);
}
