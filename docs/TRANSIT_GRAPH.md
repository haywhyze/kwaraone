# Ilorin transit graph

Based on the [fare seeds](../supabase/seed/fares.csv), [sample corridors](../src/lib/sample-corridors.ts) and [OpenStreetMap road data](../supabase/seed/osm/README.md) dated 2026-12-19. Run `pnpm routes:test --inventory` after rebuilding the roads to refresh this file.

## Routes generated from roads

The road graph connects **479 major junctions** and includes 553 distinct junctions and stop anchors in total. It stores 7,312 directed links, including 3,050 walking links. The planner combines them on request. Each direction counts separately, giving 228,962 possible junction pairs per vehicle.

| Mode | Directed links | Reachable junction pairs |
| --- | ---: | ---: |
| cab | 1,418 | 228,962 |
| keke | 1,496 | 204,757 |
| okada | 1,348 | 160,854 |

These counts measure road access. A shared vehicle may stop earlier or follow a different route. Inferred journeys are marked sample and ask the passenger to check with the driver. Passing a junction adds no transfer, boarding time or extra fare. Existing direct rides keep their corridor and fare rules.

Use the Junctions layer on the map to find a code. Try “J1818779405 to J3460498828” or “Abeg, how I go reach J3460498828 from J1818779405?”

## Existing fares and corridors

The core graph has **74 nodes**. There are **91 direct ride pairs**. Counting each vehicle option separately gives **102 rides**. Each pair is counted once for both directions. There are 4 additional walking links. Together these make 212 directed edges.

Only 3 of the 102 ride options have published fare estimates. The rest use sample fares. With transfers, the planner connects 2,540 of the 2,701 possible pairs within 4 steps in daytime, with no mode preference. Time restrictions can reduce coverage.

| Mode | Two-way connections |
| --- | ---: |
| cab | 59 |
| keke | 34 |
| okada | 6 |
| vehicle unspecified | 3 |
| walk | 4 |

Including the 66 additional named places and 468 junction codes gives **608 distinct endpoints**. The map file contains 4,311 directed paths, including 4,034 walking paths. Many of these load only for a particular trip.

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
| J13203217353 | Tanke | Flower Garden (cab) • Post Office (cab) |
| J1818779348 | Ipata | Gambari Junction (cab) • Oja Oba (okada) |
| J1818779466 | Basin | Sango (keke) |
| J1818779613 | Kwara State Polytechnic | Post Office (cab) • Sango (cab) |
| J2139319469 | Unity | Adewole (keke) • Agbooba Taiwo Junction (cab) • Ita Amodu (cab) • Stadium Road Junction (cab) • Taiwo (keke) • University of Ilorin Teaching Hospital (keke) |
| J2139319721 | Gaa Akanbi | Kwara Furniture Junction (cab) • Offa Garage (keke) |
| J2139319957 | Ita Amodu | Unity (cab) |
| J2139320374 | Unity | Adewole (keke) • Agbooba Taiwo Junction (cab) • Ita Amodu (cab) • Stadium Road Junction (cab) • Taiwo (keke) • University of Ilorin Teaching Hospital (keke) |
| J2139336865 | Oja Oba | Oja Tuntun (cab) • Surulere Road (cab) |
| J2296120779 | Kwara State Government House | Post Office (cab) |
| J2296147078 | Flower Garden | Tanke (cab) |
| J2296229040 | Sango | Maraba (keke) • Post Office (cab) • Post Office (keke) |
| J2296237136 | Gaa Akanbi | Kwara Furniture Junction (cab) • Offa Garage (keke) |
| J2296318149 | Ita-Amon Junction | Adewole (cab) |
| J2296485094 | Adeta | Taiwo (keke) |
| J2296485208 | Ita-Amon Junction | Adewole (cab) |
| J2296505482 | Oke-Odo | Tipper Garage (keke) |
| J2297068320 | New Shao Garage | Oja Oba (cab) |
| J2477691199 | GSS Roundabout | Post Office (cab) |
| J5052329231 | Kwara State Government House | Post Office (cab) |
| J5559195731 | Mandate | Adewole (keke) • Geri Alimi (keke) • Post Office (keke) |
| J5559195745 | Mandate | Adewole (keke) • Geri Alimi (keke) |
| J5559195772 | Mandate | Adewole (keke) • Geri Alimi (keke) • Post Office (keke) |
| J5561326950 | Sango | Kulende Estate Junction (cab) • Kwara State Polytechnic (cab) • Oyun Bridge (cab) |
| J5561326952 | Sango | Kulende Estate Junction (cab) • Kwara State Polytechnic (cab) • Oyun Bridge (cab) |
| J5563823335 | Oke-Odo | Tipper Garage (keke) |
| J5576051823 | Oke-Odo | Tipper Garage (keke) |
| J5576051880 | Oke-Odo | Tipper Garage (keke) |
| J5578224755 | Gaa Akanbi | Kwara Furniture Junction (cab) • Offa Garage (keke) |
| J5579712544 | Kwara Furniture Junction | Gaa Akanbi (cab) |
| J5580495619 | Kwara State Government House | Post Office (cab) |
| J5580496621 | Kwara State Government House | Post Office (cab) |
| J5587787923 | Taiwo | Oja Oba (keke) • Post Office (keke) |
| J5689568499 | Ilorin International Airport | Tanke (keke) |
| J5727312297 | Ipata | Post Office (keke) |

## Junctions without a local name

Each code identifies one mapped junction. Codes are grouped by the stop used for walking access. Named junctions already appear above.

| Stop | Junction codes |
| --- | --- |
| Adeta | J12684662690 • J12684662691 • J12684662693 • J12696557326 • J1818779141 • J1818779147 • J1818779149 • J1818779150 • J1818779159 • J1818779161 • J1818779167 • J1818779168 • J1818779175 • J1818779177 • J2296386915 • J2296386918 • J2296386920 • J2296485094 |
| Adewole | J1818778938 • J2139080814 • J2296378974 • J2296378992 • J5544996481 • J5547846698 • J5547846699 • J5547964365 • J5559799859 |
| Afon Park | J2156204756 • J2624642077 |
| Agbooba Taiwo Junction | J2139319624 • J2139336856 |
| Balogun Fulani Road | J1818779356 • J1818779450 • J2391051123 • J2391051206 • J2391051212 • J2391051309 • J3005773800 • J5578747645 • J5578747667 • J5578747685 • J5580546147 • J5580546148 • J5580546150 |
| Basin | J1818779466 • J5563316881 |
| CBN Junction | J1818778925 • J2296277401 • J5578224756 |
| F Division | J1818779408 |
| Fate | J2477690698 • J2477690720 • J2477690772 • J2477690836 • J2477690925 • J2477691117 • J2477691209 • J5576190352 |
| Flower Garden | J2296147063 • J2296147068 • J2296147078 • J2296147083 • J2296147126 |
| GRA | J5575988978 |
| GSS Roundabout | J2477690782 • J2477690833 • J2477690875 • J2477690907 • J2477690923 • J2477690990 • J2477691112 • J2477691127 • J2477691199 • J5525544805 |
| Gaa Akanbi | J2139319721 • J2296237105 • J2296237136 • J5578224755 • J5578224757 • J5578224758 • J5578224760 • J5578224763 |
| Gaa Akanbi Roundabout | J1818778863 • J5577510643 • J5581869464 • J5581869467 • J5581869474 • J5581869476 • J5581869477 • J5581869478 • J5581869479 • J5581869480 • J5727407601 |
| Ganmo Market | J2625805616 • J3247595320 • J8920347534 • J8947465032 • J9049157912 |
| General Hospital Ilorin | J5578227481 |
| General Roundabout | J2139318727 • J2139318913 • J2139318973 • J2139319636 • J2139319638 • J2139319800 • J2139319856 • J5689655702 • J5689655703 |
| Geri Alimi | J2139079941 • J2139079991 • J2139080005 • J2139080043 • J2139080053 • J2139080123 • J2139080242 • J2139080259 • J2139080367 • J2139080561 • J2139080595 • J2139080600 • J2139080659 • J2139080668 • J2139080749 • J2139080775 • J2139080813 • J2139080815 • J2139080821 • J2139320044 • J2139320052 • J2139320347 • J2296499924 • J2296499981 • J4030116890 • J5533586641 • J5533586658 • J5533586661 • J5533608136 • J5543127851 • J5543127852 • J5559194707 • J5559194708 • J5572568290 • J5572568291 • J5572639778 • J5572949139 • J5572949153 • J5572949154 • J5572949155 • J5572949159 • J5572949169 • J5572949170 • J5572949171 • J5727162222 • J5727162223 • J6668996357 • J6668996365 • J6668996369 • J6668996372 • J6668996379 • J6668996380 • J6669003590 • J6669004685 |
| Ilorin Central Mosque | J2139318686 • J2139319717 • J2139320045 • J2139320131 |
| Ilorin International Airport | J13071074143 • J1810724342 • J1810724430 • J1810724467 • J2139080010 • J2139080310 • J2139080607 • J2139080725 • J2139080730 • J2139080771 • J2139080800 • J2297045994 • J2297068245 • J3832681173 • J5533296500 • J5558983536 • J5558983537 • J5567212072 • J5689568498 • J5689568499 |
| Ipata | J1818779340 • J1818779348 • J1818779438 • J3005773786 • J5689739172 • J5727312297 • J5727312298 |
| Ita Amodu | J13170597280 • J1818779089 • J2139318981 • J2139319017 • J2139319167 • J2139319746 • J2139319866 • J2139319957 • J2139319967 • J2139320108 • J2139320161 • J2139320223 • J2139320381 • J3661911110 • J5588555734 • J5590049627 • J5590049628 • J5590049629 |
| Ita-Amon Junction | J12684676512 • J12684676521 • J12684676537 • J12696557324 • J12696557325 • J12702196660 • J12702196661 • J12702196664 • J12988971582 • J12988971583 • J2296318149 • J2296485208 • J937787681 |
| Kwara Furniture Junction | J5578224725 • J5578224726 • J5579712544 • J5579712545 |
| Kwara Mall | J2296147435 |
| Kwara State Government House | J2296120779 • J2296120812 • J2296120816 • J2296120828 • J2296120840 • J2296146944 • J5052329231 • J5402007476 • J5580495618 • J5580495619 • J5580495620 • J5580496621 |
| Kwara State Polytechnic | J1816954890 • J1816954922 • J1818779613 • J3234553907 • J3247596227 • J3832437845 • J3832438776 • J3832776878 • J5703562398 |
| Kwara State Stadium | J2139319781 |
| Mandate | J14485933479 • J1818778879 • J1818778946 • J2139080273 • J3832717679 • J5559194710 • J5559194713 • J5559194714 • J5559195728 • J5559195731 • J5559195743 • J5559195745 • J5559195746 • J5559195748 • J5559195771 • J5559195772 • J5559195777 • J5577598462 |
| Maraba | J2477690736 • J2477690966 • J2477691057 • J2477691111 • J2477691163 • J5576661768 • J5576661769 |
| Ministry of Works and Transport | J2139319124 • J2139319885 • J2139320130 • J2139320221 • J2139320319 |
| NYSC Kwara State Secretariat | J2296147069 |
| New Shao Garage | J2297068320 |
| Offa Garage | J2139318697 • J2139319230 • J2139319631 • J2139320203 • J2139320285 • J2297046108 • J4030116892 |
| Oja Oba | J1818779241 • J2139318753 • J2139319018 • J2139319178 • J2139319794 • J2139319840 • J2139319955 • J2139320170 • J2139320174 • J2139320373 • J2139336825 • J2139336827 • J2139336845 • J2139336854 • J2139336865 • J2296103312 |
| Oja Tuntun | J2139336821 • J2139336841 |
| Oke-Odo | J1818778880 • J1818779020 • J2296505430 • J2296505482 • J5563823335 • J5563823336 • J5563823361 • J5565669022 • J5567246228 • J5567246229 • J5576051823 • J5576051828 • J5576051880 • J5576051881 |
| Oko-Olowo Junction | J13071074144 • J2178993234 • J2296318360 |
| Old Shao Garage | J2296081622 • J2296318341 |
| Olunlade | J5557214967 • J5557214968 • J5558953641 • J5558953642 |
| Omoda Roundabout | J1818779414 • J1818779529 • J2139079997 • J2139080040 • J2139080080 • J2139080097 • J2139080141 • J2139080158 • J2139080222 • J2139080696 • J2139080759 • J2139080855 • J2178992934 • J2178993126 • J2296318079 • J2296318164 • J2296318273 • J5572579215 • J5580032126 • J5580032127 • J5580032128 |
| Oyun Bridge | J13167694086 • J13167694100 • J3832592706 |
| Pakata Roundabout | J1818779405 • J5577631242 • J5577631246 • J5577631250 • J5727125067 • J5727125069 • J5727125075 |
| Pipeline Junction, Offa Garage Road | J2139319973 • J2139319990 • J2297034548 • J5533548929 • J5534145426 |
| Post Office | J2139319376 • J3460498828 • J3460498830 • J5580774209 • J5580774210 |
| Sango | J1818779565 • J2296229040 • J2477691102 • J5561326947 • J5561326949 • J5561326950 • J5561326951 • J5561326952 |
| Sawmill | J2296410608 • J5572949136 • J5572949137 • J5572949145 • J5572949146 • J5572949147 • J5572949148 • J5572949149 • J5572949150 • J5578325301 |
| Sobi Hill | J13071074342 • J13071074360 • J1583116200 • J2178992998 • J2296485299 • J3832752578 • J3835538709 • J937788438 |
| Soludero Bus Terminal | J2139318637 • J2139318658 • J2139319110 • J2139319447 • J2139319534 • J2139319618 • J2139319637 • J2139319935 • J2139319941 • J2139320012 • J2139320297 • J5580935024 • J5580935025 |
| Stadium Road Junction | J5588555683 |
| Surulere Road | J2139336868 |
| Taiwo | J2139318783 • J2139318960 • J2139319007 • J2139319032 • J2139319038 • J2139319104 • J2139319241 • J2139319692 • J2139320033 • J2139320193 • J2139320205 • J2296071027 • J4086657668 • J5578803709 • J5578803710 • J5580935022 • J5587787922 • J5587787923 |
| Tanke | J11397339479 • J13203217353 • J1818779097 • J5052329269 • J5052336408 • J5052337122 • J5582380487 • J5582380514 |
| Tipper Garage | J1818779046 • J5582182302 • J5582182305 • J5582182306 • J5582182315 • J5582182316 • J5582182318 |
| Unity | J2139319231 • J2139319441 • J2139319469 • J2139319724 • J2139319827 • J2139320343 • J2139320374 • J2296354651 • J5576364377 • J5576364378 • J5576364403 • J5727249206 • J5727249207 • J8941175230 • J8941175231 |
| University of Ilorin | J1818778973 • J3234553491 • J3234553724 • J3236973150 • J3247596103 • J3832217515 |
| University of Ilorin Teaching Hospital | J2296410723 |
