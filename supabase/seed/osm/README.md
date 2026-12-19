# OpenStreetMap extract for Ilorin

Pulled once on 2026-12-18 from overpass-api.de (bbox 8.30,4.40 to 8.62,4.75). Data © OpenStreetMap contributors, ODbL.
Kept here so the seed can be rebuilt without querying OSM again. Nothing in the app calls Overpass or Nominatim.

- `ilorin-places.json`: `place=*`, `amenity=marketplace` and names matching the everyday areas.
- `ilorin-extra.json`: names matching the secondary areas, markets and wards.

OSM has almost no neighbourhood nodes for Ilorin, so each area in `../areas.csv` takes its point from a named
junction, road, bus stop or market in these files (`osm_ref` column). Areas not found here (Agbarere, Idi-Ape,
Karuma, Gada, Sango cattle market) are left out. Idofian is a town about 25 km south-east of Ilorin, so it's out too.
Wards are labels only (INEC 2015 directory), with no coordinates.

- `kwara-towns.json` (pulled 2026-12-18, same source): town and village nodes elsewhere in Kwara, for farm areas in the
  harvest job. Share, Omu Aran, Lafiagi, Pategi, Jebba, Kaiama (the town node), Ajasse Ipo, Oro, Igbaja, Idofian and
  Shonga are in `../areas.csv` with no LGA. Left out: Oke Oyi (the node sits near Omu Aran, which looks wrong) and the
  second Kaiama node. Ilorin and Offa have no place node by those names in the extract; "near Ilorin" uses the centre
  of the Ilorin areas instead.

GRA (changed 2026-12-19): the point is the centre of the nine OSM nodes whose names say GRA (queried once from
overpass-api.de, bbox 8.45,4.54 to 8.51,4.61): 13047974743 (Radio Kwara, Ilofa Road), 13047974746 (Offa Road),
13047974879 (Fate Road), 13047975226 (Ahmadu Bello Way), 13047975369 (Ipaye Road), 13048283352 (Flower Garden Road),
13048286702 (Forest Road), 13048286719 (Aderemi Adeleye Street), 13048286734 (Umaru Audi Road). It was the Ipaye Road
node alone, on the south-west edge and about 1.5 km from this centre.

`areas.point_source` says where a point comes from: `osm` (the feature in `osm_ref`) or `override` (our own point,
reason in `point_note`). In `areas.csv` a blank `point_source` means `osm`; only overrides fill the last two columns.

## Ilorin road routing

The 19 December 2026 [OpenStreetMap](https://www.openstreetmap.org/copyright) snapshot covers
8.38–8.61 N, 4.43–4.73 E. The road extract, indices and route geometry are derived databases
© OpenStreetMap contributors, available under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
`ilorin-roads.json.gz` contains 22,374 highway ways and 181,690 nodes. It retains routing tags,
road names and topology, with coordinates in ten-millionths of a degree. No turn restrictions
were returned. The importer stops for review if any appear in a future extract.

Run `pnpm roads:build` from the repository root to regenerate both Worker indices and the three
public map assets offline. Run `pnpm roads:test` to rebuild in memory, compare all outputs,
verify every segment and check reachability for every ordered junction pair against the full
extract. For a deliberate refresh, run `node scripts/roads/import.ts` with
a saved Overpass JSON response as its argument, or omit the argument for a new download.
Review changed coverage, road names, access tags, landmarks and restriction sources before
updating the fixtures. Old map links expire when the path version changes.

### Coverage and evidence

- A major junction is an in-bounds node with at least three distinct arms on motorway, trunk,
  primary, secondary or tertiary roads including their links. All 467 are shown. Including
  all 36 roundabout ways adds 16 points, for 483 total. Split carriageways may have several
  points. This counts OSM junction nodes, not separately named neighbourhoods.
- Four motorway forks are map-only. The other 479 keep their exact routing keys internally.
  Use the Junctions layer to select pins or type familiar stop names in chat. Matching stops
  use their names. Other pins use the closest named stop or landmark from the seed directory,
  measured from its original coordinates. Beyond 750 m the label gives a compass direction
  instead of saying “near”. A shared label never moves a pin or merges two carriageways.
  The planner retains direct fares and
  corridors, including their vehicle and hire rules. Between junctions it can infer a single
  ride instead of detouring through the nearest walking stops. It also checks for a road
  path when no listed itinerary connects two anchors. These routes are samples. Ask the
  driver whether they go that far and confirm the fare. A road does not prove shared service.
- The compiler keeps the first junctions reached on shortest travel-time paths per mode.
  It writes costs and labels to `src/lib/junctions.generated.ts`. The versioned map asset
  `public/ilorin-routing.json` also has the geometry. Chat and map run the same search on
  those links. Price and boarding delay apply once to the entire journey. The separate
  `public/ilorin-trips.json` keeps existing corridor, walk and through-ride links working.
  The closest boarding stop remains available for walks. For approaches over 1.5 km, ask
  before assuming a long walk. Explicit walking trips support paths up to 5 km.
- The 85 stop anchors reuse the area and place seeds. The [Ilorin intersection study, Table 2](https://journals.abuad.edu.ng/ajeas/article/download/1959/1146/8376#page=4)
  supplies eleven junction names. The [bus-stop survey](https://www.researchgate.net/publication/376587223_IMPACT_OF_BUS_STOP_CHARACTERISTICS_ON_TRANSPORTATION_IN_ILORIN_METROPOLIS)
  supplies field locations, including Olunlade, Geri Alimi, the airport stop and Kwara Poly.
  See `scripts/roads/stops.ts` for individual OSM and survey references. Other checks include
  [Oko Olowo](https://www.geonames.org/12220044/oko-olowo.html),
  [Royals](https://ng.near-place.com/restaurant-nearby-royals-eatery-sultan-road-junction-off-ibrahim-taiwo-road-ilorin),
  [Ita Amodu](https://nigeria.worldplaces.me/review/203380236-ita-amodu.html) and
  [Tunde Idiagbon Bridge at Tipper Garage](https://kwarastate.gov.ng/key-projects/).
  Boarding points are approximate. The compiler snaps them to connected roads within 220 m,
  allowing 850 m for the university campus centre. The airport stop is on the approach road.
- Another 55 area and place records, including Ojagboro Market, are walking endpoints.
  The builder skips wards, roads, low-confidence pins and points more than 120 m from
  the connected pedestrian network. It checks both directions to a boarding point
  within 5 km. These walks use the same 1.5 km confirmation rule.
  Older links remain valid only for the unchanged, versioned set of original paths.
- The builder tests short extensions of existing rides to nearby landmarks and junctions.
  The driver must approach within 30 m of the stop on the existing route, then continue
  for at most 1.5 km on the same major road. The check excludes turns onto other roads,
  U-turns, roundabouts, links and restricted segments. The chat offers this only for a
  sample ride and asks the passenger to check with the driver. The original walk remains
  the fallback. See the [node and route inventory](../../../docs/TRANSIT_GRAPH.md).
- Offline Dijkstra searches use directed road segments, roundabouts, access, barriers, surface
  and road-class speeds. Distances sum the mapped segments. Times use sample moving speeds
  and three minutes per boarding. No live traffic, timetables or operator GPS tracks are available.
  Fare data comes from the existing listings, with three published Daily Trust estimates dated
  29 December 2025. Other fares, additional connections in `src/lib/sample-corridors.ts` and
  journey times are samples. Connections generated from roads are never recorded as listings.

### Sample local fares

A shared seat starts at ₦100 for keke or ₦150 for a cab. Bikes start at ₦200
for the whole vehicle. Each new ride includes the first kilometre. Each subsequent kilometre
costs 80% of the previous kilometre's increment, with partial kilometres charged
proportionally. For example, a bike trip of 2.5 km costs ₦200 + ₦160 + ₦64
before rounding. On a long single leg the unrounded base approaches ₦500
for a keke seat, ₦750 for a cab seat and ₦1,000 for a bike. A transfer starts a new fare.

Allow ₦50 per seat or bike above the base for the upper estimate. For a
charter, multiply both ends by three for keke or four for cab before rounding.
Round each end to the nearest ₦50 through ₦500 and nearest ₦100 above ₦500.
Halfway amounts round up. Keep at least one price step between estimates.
At 2 km the keke base of ₦180 rounds to ₦200, the cab base of ₦270
rounds to ₦250 and the bike base of ₦360 rounds to ₦350. The sample ranges
are ₦200 to ₦250 for keke, ₦250 to ₦300 for cab and ₦350 to ₦400 for bike. Walking is free.
Apply the same rounding to all-sample trip totals. Keep the calculation details internal.
Trips with published fares retain the exact sum. These are sample assumptions
in `src/lib/fare-model.ts`.

The seed lists amounts in the printed direction. Recalculate sample prices on the
selected road path before comparing routes. Published amounts and vehicle descriptions
stay unchanged. Four older sample bus records map to the corresponding compiled cab
links for compatibility. A bus-only query asks about alternatives. Intercity motor parks
are separate. Offa Garage to Tipper Garage via Pipeline is a sample connection. No
operator schedule or through service has been verified.

### Restrictions checked on 19 December 2026

- [Kwara State, 13 November 2024](https://kwarastate.gov.ng/press_releases/kwara-govt-says-shuttle-buses-taxi-permitted-on-ahmadu-bello-way/)
  permits taxis and shuttle buses on Ahmadu Bello Way. [KWARTMA, 5 April 2025](https://www.kwaramoc.com.ng/2025/04/kwartma-outlines-alternative-routes-as.html)
  bars commercial motorcycles and tricycles from both using and crossing it. The compiler
  blocks every mapped spelling, two connecting circles and their shared vertices for these
  modes. The GRA cab uses an explicit waypoint on the appropriate carriageway in each direction.
- [Kwara State, 15 October 2026](https://www.kwaramoc.com.ng/2026/10/kwsg-community-policing-council-urge.html?hl=en_US)
  confirms 6 am to 9 pm for commercial motorcycles and tricycles. Untimed requests give a
  daytime plan. Timed requests check each leg in Lagos time, including its estimated end.
  A ride with an unspecified vehicle is also withheld during restricted hours.
- [A 2012 report](https://www.ilorin.info/fullnews.php?id=1815) lists additional motorcycle
  restrictions. Current enforcement and precise boundaries could not be confirmed. The compiler
  conservatively excludes matching named roads and the approximate GRA core for okada.
  This can cause a detour. Unnamed roads, missing tags or subsequent local orders can change
  what is possible on the ground. Confirm the service and signage locally.
