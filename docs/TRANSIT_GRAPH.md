# Ilorin transit graph

Based on the [fare seeds](../supabase/seed/fares.csv), [sample corridors](../src/lib/sample-corridors.ts) and [OpenStreetMap road data](../supabase/seed/osm/README.md) dated 2026-12-19. Run `pnpm routes:test --inventory` after rebuilding the roads to refresh this file.

## Routes generated from roads

The road graph connects **479 major junctions** and includes 553 distinct junctions and stop anchors in total. It stores 7,312 directed links, including 3,050 walking links. The planner combines them on request. Each direction counts separately, giving 228,962 possible junction pairs per vehicle.

| Mode | Directed links | Reachable junction pairs |
| --- | ---: | ---: |
| cab | 1,418 | 228,962 |
| keke | 1,496 | 204,757 |
| okada | 1,348 | 160,854 |

These counts measure road access. Service and transfer points are estimates. Published fares stay intact. The default is a shared cab or keke. Ask explicitly for a charter or bike.

Sample shared rides change at the next major stop on the path or the first mapped junction or pickup at or beyond 5 km, whichever comes first. Each boarding starts a new fare and adds three minutes. Pins within 100 m of a boarding or destination count as the same intersection. Distance alone never triggers a transfer in the last 250 m. A short conditional extension past the final stop keeps its walking fallback. Without a suitable intermediate stop the ride continues to the destination.

The 20 sample transfer landmarks are Post Office, Challenge, Tanke Junction, Oja Oba, Ipata, Unity, Taiwo, Offa Garage, Geri Alimi, Tipper Garage, Sango, Maraba, Mandate, Adeta, Gaa Akanbi Roundabout, Oke-Odo, General Roundabout, Fate, Oja Tuntun, Oko-Olowo Junction.

On the map, open Junctions, pick a starting point and tap the destination. Choose **Plan trip in chat** to review the trip before sending. You can also type named stops such as “Pakata Roundabout to Ilorin Train Station”.

## Existing fares and corridors

The core graph has **74 nodes**. There are **91 direct ride pairs**. Counting each vehicle option separately gives **102 rides**. Each pair is counted once for both directions. There are 4 additional walking links. Together these make 212 directed edges.

Only 3 of the 102 ride options have published fare estimates. The rest use sample fares. With transfers, the planner connects 2,467 of the 2,701 possible pairs within 4 steps in daytime, with no mode preference. Time restrictions can reduce coverage.

| Mode | Two-way connections |
| --- | ---: |
| cab | 59 |
| keke | 34 |
| okada | 6 |
| vehicle unspecified | 3 |
| walk | 4 |

Including the 66 additional named places and 468 unnamed junctions gives **608 distinct endpoints**. The map file contains 4,311 directed paths, including 4,034 walking paths. Many of these load only for a particular trip.

## Core nodes and their direct connections

Each row lists the destinations reachable in one step. A destination can appear under multiple modes. The same connection appears at both ends.

| Node | Direct neighbours by mode |
| --- | --- |
| Adeta | **cab** · Oko-Olowo Junction<br>**keke** · Taiwo |
| Adewole | **cab** · General Hospital Ilorin • General Roundabout • Ita-Amon Junction<br>**keke** · Mandate • Unity |
| Afon Park | **cab** · Offa Garage |
| Agbooba Taiwo Junction | **cab** · Unity |
| Ajar Street Junction | **cab** · Tanke |
| Anchormed Hospital Junction | **cab** · Tanke |
| Awolowo Junction | **cab** · Tanke |
| Balogun Fulani Road | **cab** · Ipata |
| Basin | **keke** · Fate • Sango<br>**okada** · Fate |
| CBN Junction | **cab** · Offa Garage |
| Challenge | **cab** · Post Office<br>**keke** · Offa Garage • Post Office • Taiwo • Unity<br>**okada** · Offa Garage<br>**walk** · Ilorin Train Station |
| Chapel Junction | **cab** · Tanke |
| F Division | **cab** · Tanke |
| Fate | **cab** · Kwara Mall<br>**keke** · Basin • Post Office • Tanke • Unity<br>**okada** · Basin • Tanke |
| Flower Garden | **cab** · Tanke |
| GRA | **cab** · Post Office |
| GSS Roundabout | **cab** · Post Office |
| Gaa Akanbi | **cab** · Kwara Furniture Junction<br>**keke** · Offa Garage • Tanke |
| Gaa Akanbi Roundabout | **cab** · Offa Garage |
| Gambari Junction | **cab** · Ipata |
| Ganmo Market | **cab** · Offa Garage |
| General Hospital Ilorin | **cab** · Adewole |
| General Roundabout | **cab** · Adewole |
| Geri Alimi | **cab** · JSS Junction • Post Office • Sawmill<br>**keke** · Mandate |
| Ilorin Central Mosque | **walk** · Oja Oba |
| Ilorin International Airport | **keke** · Tanke |
| Ilorin Train Station | **walk** · Challenge |
| Ipata | **cab** · Balogun Fulani Road • Gambari Junction<br>**keke** · Oja Oba • Post Office<br>**okada** · Oja Oba |
| Ita Amodu | **cab** · Unity |
| Ita-Amon Junction | **cab** · Adewole |
| JSS Junction | **cab** · Geri Alimi |
| Kilanko Junction | **walk** · Offa Garage |
| Kulende Estate Junction | **cab** · Sango |
| Kwara Furniture Junction | **cab** · Gaa Akanbi |
| Kwara Mall | **cab** · Fate |
| Kwara State Government House | **cab** · Post Office |
| Kwara State Internal Revenue Service | **cab** · Post Office |
| Kwara State Polytechnic | **cab** · Post Office • Sango |
| Kwara State Stadium | **cab** · Taiwo |
| MFM Junction | **cab** · Tanke |
| Mandate | **keke** · Adewole • Geri Alimi • Post Office<br>**vehicle unspecified** · Offa Garage |
| Maraba | **cab** · Sabo-Oke<br>**keke** · Post Office • Sango |
| Ministry of Works and Transport | **cab** · Post Office |
| NYSC Kwara State Secretariat | **cab** · Post Office |
| New Shao Garage | **cab** · Oja Oba |
| Offa Garage | **cab** · Afon Park • CBN Junction • Gaa Akanbi Roundabout • Ganmo Market • Pipeline Junction, Offa Garage Road • Tanke • Tipper Garage<br>**keke** · Challenge • Gaa Akanbi • Tanke • Tipper Garage<br>**okada** · Challenge • Tanke • Tipper Garage<br>**vehicle unspecified** · Mandate • Olunlade<br>**walk** · Kilanko Junction |
| Oja Oba | **cab** · New Shao Garage • Oja Tuntun • Oko-Olowo Junction • Old Shao Garage • Omoda Roundabout • Pakata Roundabout • Sobi • Sobi Hill • Surulere Road<br>**keke** · Ipata • Post Office • Taiwo<br>**okada** · Ipata<br>**walk** · Ilorin Central Mosque |
| Oja Tuntun | **cab** · Oja Oba |
| Oke-Odo | **cab** · University of Ilorin<br>**keke** · Tipper Garage |
| Oko-Olowo Junction | **cab** · Adeta • Oja Oba |
| Old Shao Garage | **cab** · Oja Oba |
| Olunlade | **vehicle unspecified** · Offa Garage • Post Office |
| Omoda Roundabout | **cab** · Oja Oba |
| Oyun Bridge | **cab** · Sango |
| Pakata Roundabout | **cab** · Oja Oba |
| Pipeline Junction, Offa Garage Road | **cab** · Offa Garage |
| Post Office | **cab** · Challenge • GRA • GSS Roundabout • Geri Alimi • Kwara State Government House • Kwara State Internal Revenue Service • Kwara State Polytechnic • Ministry of Works and Transport • NYSC Kwara State Secretariat • Sango • Tanke • University of Ilorin<br>**keke** · Challenge • Fate • Ipata • Mandate • Maraba • Oja Oba • Sango • Taiwo • Tanke • Unity<br>**vehicle unspecified** · Olunlade<br>**walk** · Soludero Bus Terminal |
| Royals Junction | **cab** · Taiwo |
| Sabo-Oke | **cab** · Maraba |
| Sango | **cab** · Kulende Estate Junction • Kwara State Polytechnic • Oyun Bridge • Post Office<br>**keke** · Basin • Maraba • Post Office |
| Sanrab | **cab** · Tanke |
| Sawmill | **cab** · Geri Alimi |
| Sobi | **cab** · Oja Oba |
| Sobi Hill | **cab** · Oja Oba |
| Soludero Bus Terminal | **walk** · Post Office |
| Stadium Road Junction | **cab** · Unity |
| Surulere Road | **cab** · Oja Oba |
| Taiwo | **cab** · Kwara State Stadium • Royals Junction<br>**keke** · Adeta • Challenge • Oja Oba • Post Office • Unity |
| Tanke | **cab** · Ajar Street Junction • Anchormed Hospital Junction • Awolowo Junction • Chapel Junction • F Division • Flower Garden • MFM Junction • Offa Garage • Post Office • Sanrab • Tanke Pipeline Junction • University of Ilorin<br>**keke** · Fate • Gaa Akanbi • Ilorin International Airport • Offa Garage • Post Office • Tipper Garage • Unity<br>**okada** · Fate • Offa Garage |
| Tanke Pipeline Junction | **cab** · Tanke |
| Tipper Garage | **cab** · Offa Garage • University of Ilorin<br>**keke** · Offa Garage • Oke-Odo • Tanke<br>**okada** · Offa Garage |
| Unity | **cab** · Agbooba Taiwo Junction • Ita Amodu • Stadium Road Junction<br>**keke** · Adewole • Challenge • Fate • Post Office • Taiwo • Tanke • University of Ilorin Teaching Hospital |
| University of Ilorin | **cab** · Oke-Odo • Post Office • Tanke • Tipper Garage |
| University of Ilorin Teaching Hospital | **keke** · Unity |

## Additional named endpoints

Each place has a mapped walking connection. Distances below run from the associated stop to the place.

| Place | Stop | Walk |
| --- | --- | ---: |
| A Division | Unity | 404 m |
| A Division Police Station | Unity | 444 m |
| Adangba | Fate | 437 m |
| Agbo-Oba | University of Ilorin Teaching Hospital | 1.2 km |
| Ago | Oja Oba | 871 m |
| Akerebiata | New Shao Garage | 1.4 km |
| Al-Hikmah University | Adeta | 1.4 km |
| B Division Police Station | General Roundabout | 369 m |
| Baba Ode | Kwara Furniture Junction | 1.6 km |
| Baboko Market | Oja Tuntun | 654 m |
| Banquet Hall | Kwara State Internal Revenue Service | 345 m |
| Bishop Smith Junction | Gaa Akanbi | 398 m |
| Civil Service Hospital | Ministry of Works and Transport | 515 m |
| College of Arabic and Islamic Legal Studies | University of Ilorin Teaching Hospital | 1.1 km |
| Computer Village Ilorin | Stadium Road Junction | 542 m |
| Court of Appeal Ilorin | Kwara State Internal Revenue Service | 483 m |
| Court of Appeal Junction | Fate | 544 m |
| Dada Pottery | New Shao Garage | 2.1 km |
| ECWA Church Fate-Tanke | Fate | 1.1 km |
| Emir's Palace | Oja Oba | 428 m |
| Emir's Palace Roundabout | Oja Oba | 52 m |
| Federal Government College, Ilorin | Oko-Olowo Junction | 1.8 km |
| Federal High Court | Kwara Mall | 442 m |
| Federal Secretariat | Fate | 496 m |
| First ECWA Church | Taiwo | 436 m |
| Gaa Imam | Gaa Akanbi | 842 m |
| Gaa Saka | Adeta | 2.7 km |
| Ganmo Central Mosque | Ganmo Market | 512 m |
| Government Day Secondary School, Adeta | Adeta | 354 m |
| Government Day Secondary School, Tanke | Tanke | 305 m |
| Government Secondary School, Ilorin | GSS Roundabout | 382 m |
| Graceland | Offa Garage | 567 m |
| High Court of Justice Ilorin | NYSC Kwara State Secretariat | 539 m |
| Ilorin National Museum | Kwara State Government House | 437 m |
| Ilorin South Local Government Secretariat | Ipata | 149 m |
| Ipata Oloje Spare Parts Market | Ita-Amon Junction | 944 m |
| Irewolede | Stadium Road Junction | 2.7 km |
| Ita Alamu | Olunlade | 1.2 km |
| JAMB Office Ilorin | Kwara Furniture Junction | 1.5 km |
| Kankatu Market | Balogun Fulani Road | 1.2 km |
| Kwara ADP | GSS Roundabout | 919 m |
| Kwara Hotel | Kwara State Internal Revenue Service | 421 m |
| Kwara State College of Education | Sawmill | 697 m |
| Kwara State Library | Post Office | 259 m |
| Lajorin Junction | Maraba | 577 m |
| Michael Imoudu Institute | Afon Park | 2.1 km |
| Ministry of Health Kwara | Fate | 145 m |
| NTA Ilorin | Kwara Mall | 747 m |
| New Kulende Market | Sango | 585 m |
| Nigeria Immigration Service Ilorin | Oyun Bridge | 1.7 km |
| Obo Market | Challenge | 188 m |
| Offa Garage Park A | Offa Garage | 272 m |
| Ojagboro Market | Ipata | 253 m |
| Okekura | Oja Oba | 459 m |
| Okelele | Omoda Roundabout | 1.8 km |
| Olorunsogo | Mandate | 1.1 km |
| Opo Malu | Taiwo | 474 m |
| Queen Elizabeth School | General Roundabout | 104 m |
| Rhema Chapel | Tipper Garage | 301 m |
| Sobi Specialist Hospital | Old Shao Garage | 940 m |
| St Barnabas Junction | Post Office | 455 m |
| St Joseph's Cathedral | Taiwo | 618 m |
| Stella Obasanjo Hall | Gaa Akanbi | 146 m |
| Winners Chapel | Gaa Akanbi | 842 m |
| Winners Chapel Adewole | Adewole | 709 m |
| Yoruba Road Market | Ministry of Works and Transport | 377 m |

## Possible same-road drop-offs

The planner can suggest 73 one-way extensions to 39 endpoints (4 named places and 35 junctions). These are sample options based on road geometry. Confirm with the driver before boarding. If they stop earlier, the planner gives the walking distance.

| Destination | Via | Ask at |
| --- | --- | --- |
| Government Day Secondary School, Tanke | Tanke | Flower Garden (cab) • Post Office (cab) |
| Ilorin South Local Government Secretariat | Ipata | Balogun Fulani Road (cab) • Gambari Junction (cab) • Oja Oba (keke) • Oja Oba (okada) |
| Ojagboro Market | Ipata | Post Office (keke) |
| Stella Obasanjo Hall | Gaa Akanbi | Kwara Furniture Junction (cab) • Offa Garage (keke) |
| Near Government Day Secondary School, Tanke | Tanke | Flower Garden (cab) • Post Office (cab) |
| Near Ilorin South Local Government Secretariat | Ipata | Gambari Junction (cab) • Oja Oba (okada) |
| Near Basin | Basin | Sango (keke) |
| East of Kwara State Polytechnic | Kwara State Polytechnic | Post Office (cab) • Sango (cab) |
| Near A Division | Unity | Adewole (keke) • Agbooba Taiwo Junction (cab) • Ita Amodu (cab) • Stadium Road Junction (cab) • Taiwo (keke) • University of Ilorin Teaching Hospital (keke) |
| Near Bishop Smith Junction | Gaa Akanbi | Kwara Furniture Junction (cab) • Offa Garage (keke) |
| Near Ita Amodu | Ita Amodu | Unity (cab) |
| Near Obo Market | Unity | Adewole (keke) • Agbooba Taiwo Junction (cab) • Ita Amodu (cab) • Stadium Road Junction (cab) • Taiwo (keke) • University of Ilorin Teaching Hospital (keke) |
| Near Emir's Palace Roundabout | Oja Oba | Oja Tuntun (cab) • Surulere Road (cab) |
| Near Ilorin National Museum | Kwara State Government House | Post Office (cab) |
| Near GRA | Flower Garden | Tanke (cab) |
| Near Sango | Sango | Maraba (keke) • Post Office (cab) • Post Office (keke) |
| Near Stella Obasanjo Hall | Gaa Akanbi | Kwara Furniture Junction (cab) • Offa Garage (keke) |
| North of Ipata Oloje Spare Parts Market | Ita-Amon Junction | Adewole (cab) |
| Near Government Day Secondary School, Adeta | Adeta | Taiwo (keke) |
| North of Ipata Oloje Spare Parts Market | Ita-Amon Junction | Adewole (cab) |
| East of Oke-Odo | Oke-Odo | Tipper Garage (keke) |
| Near New Shao Garage | New Shao Garage | Oja Oba (cab) |
| Near GSS Roundabout | GSS Roundabout | Post Office (cab) |
| Near Ilorin National Museum | Kwara State Government House | Post Office (cab) |
| Near Al-Hikmah University | Mandate | Adewole (keke) • Geri Alimi (keke) • Post Office (keke) |
| Near Al-Hikmah University | Mandate | Adewole (keke) • Geri Alimi (keke) |
| Near Mandate | Mandate | Adewole (keke) • Geri Alimi (keke) • Post Office (keke) |
| Near Sango | Sango | Kulende Estate Junction (cab) • Kwara State Polytechnic (cab) • Oyun Bridge (cab) |
| Near Sango | Sango | Kulende Estate Junction (cab) • Kwara State Polytechnic (cab) • Oyun Bridge (cab) |
| Near Oke-Odo | Oke-Odo | Tipper Garage (keke) |
| East of Oke-Odo | Oke-Odo | Tipper Garage (keke) |
| East of Oke-Odo | Oke-Odo | Tipper Garage (keke) |
| Near Bishop Smith Junction | Gaa Akanbi | Kwara Furniture Junction (cab) • Offa Garage (keke) |
| Near Kwara Furniture Junction | Kwara Furniture Junction | Gaa Akanbi (cab) |
| Near Kwara State Government House | Kwara State Government House | Post Office (cab) |
| Near Kwara State Government House | Kwara State Government House | Post Office (cab) |
| Near First ECWA Church | Taiwo | Oja Oba (keke) • Post Office (keke) |
| South of Ilorin International Airport | Ilorin International Airport | Tanke (keke) |
| Near Ojagboro Market | Ipata | Post Office (keke) |

## Junctions without a local name

Several junctions can share a landmark. Selecting a pin keeps its exact location. The nearest boarding stop on foot may differ from the nearest landmark.

| Map label | Junctions |
| --- | ---: |
| East of Ganmo Central Mosque | 2 |
| East of Geri Alimi | 4 |
| East of Ilorin International Airport | 1 |
| East of Kwara State Polytechnic | 7 |
| East of Oke-Odo | 7 |
| East of Oko-Olowo Junction | 1 |
| East of Unilorin Central Mosque | 2 |
| Near A Division | 6 |
| Near A Division Police Station | 2 |
| Near Adeta | 18 |
| Near Adewole | 2 |
| Near Afon Park | 2 |
| Near Agbooba Taiwo Junction | 1 |
| Near Ago | 2 |
| Near Al-Hikmah University | 7 |
| Near B Division Police Station | 4 |
| Near Baba Ode | 2 |
| Near Baboko Market | 4 |
| Near Balogun Fulani Road | 13 |
| Near Basin | 1 |
| Near Bishop Smith Junction | 2 |
| Near CBN Junction | 1 |
| Near Computer Village Ilorin | 15 |
| Near Dada Pottery | 1 |
| Near Emir's Palace Roundabout | 8 |
| Near F Division | 1 |
| Near Fate | 7 |
| Near Federal Government College, Ilorin | 1 |
| Near First ECWA Church | 2 |
| Near Flower Garden | 1 |
| Near GRA | 5 |
| Near GSS Roundabout | 10 |
| Near Gaa Akanbi | 5 |
| Near Gaa Akanbi Roundabout | 11 |
| Near Gaa Saka | 1 |
| Near General Hospital Ilorin | 1 |
| Near General Roundabout | 5 |
| Near Geri Alimi | 26 |
| Near Government Day Secondary School, Adeta | 1 |
| Near Government Day Secondary School, Tanke | 2 |
| Near High Court of Justice Ilorin | 1 |
| Near Ilorin Central Mosque | 6 |
| Near Ilorin International Airport | 1 |
| Near Ilorin National Museum | 6 |
| Near Ilorin South Local Government Secretariat | 3 |
| Near Ilorin Train Station | 6 |
| Near Ipata | 2 |
| Near Irewolede | 4 |
| Near Ita Alamu | 4 |
| Near Ita Amodu | 8 |
| Near Ita-Amon Junction | 7 |
| Near Kankatu Market | 1 |
| Near Kwara Furniture Junction | 4 |
| Near Kwara Mall | 1 |
| Near Kwara State Government House | 8 |
| Near Lajorin Junction | 7 |
| Near Mandate | 7 |
| Near Ministry of Health Kwara | 1 |
| Near Ministry of Works and Transport | 5 |
| Near New Kulende Market | 1 |
| Near New Shao Garage | 1 |
| Near Obo Market | 1 |
| Near Offa Garage | 5 |
| Near Oja Oba | 2 |
| Near Ojagboro Market | 2 |
| Near Oke-Odo | 2 |
| Near Okelele | 8 |
| Near Oko-Olowo Junction | 1 |
| Near Olorunsogo | 2 |
| Near Omoda Roundabout | 11 |
| Near Opo Malu | 6 |
| Near Oyun Bridge | 3 |
| Near Pakata Roundabout | 7 |
| Near Pipeline Junction, Offa Garage Road | 3 |
| Near Queen Elizabeth School | 2 |
| Near Royals Junction | 1 |
| Near Sango | 7 |
| Near Sawmill | 2 |
| Near Sobi Hill | 1 |
| Near Sobi Specialist Hospital | 1 |
| Near Soludero Bus Terminal | 10 |
| Near St Barnabas Junction | 2 |
| Near St Joseph's Cathedral | 2 |
| Near Stella Obasanjo Hall | 1 |
| Near Taiwo | 10 |
| Near Tanke | 6 |
| Near Tipper Garage | 7 |
| Near Unilorin Central Mosque | 2 |
| Near University of Ilorin Teaching Hospital | 1 |
| Near Winners Chapel Adewole | 7 |
| North of Basin | 1 |
| North of Idofian | 1 |
| North of Ipata Oloje Spare Parts Market | 5 |
| North of Kwara State Polytechnic | 2 |
| North of Okelele | 1 |
| North of Oko-Olowo Junction | 2 |
| North of Old Shao Garage | 4 |
| South of Baba Ode | 2 |
| South of Ganmo Market | 1 |
| South of Geri Alimi | 2 |
| South of Ilorin International Airport | 13 |
| South of Irewolede | 8 |
| South of University of Ilorin | 5 |
| West of Gaa Saka | 2 |
| West of Idofian | 2 |
| West of Ilorin International Airport | 5 |
| West of Irewolede | 18 |
| West of University of Ilorin | 1 |
