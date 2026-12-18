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
