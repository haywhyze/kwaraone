# OpenStreetMap extract for Ilorin

Pulled once on 2026-12-18 from overpass-api.de (bbox 8.30,4.40 to 8.62,4.75). Data © OpenStreetMap contributors, ODbL.
Kept here so the seed can be rebuilt without querying OSM again. Nothing in the app calls Overpass or Nominatim.

- `ilorin-places.json`: `place=*`, `amenity=marketplace` and names matching the everyday areas.
- `ilorin-extra.json`: names matching the secondary areas, markets and wards.

OSM has almost no neighbourhood nodes for Ilorin, so each area in `../areas.csv` takes its point from a named
junction, road, bus stop or market in these files (`osm_ref` column). Areas not found here (Agbarere, Idi-Ape,
Karuma, Gada, Sango cattle market) are left out. Idofian is a town about 25 km south-east of Ilorin, so it's out too.
Wards are labels only (INEC 2015 directory), with no coordinates.
