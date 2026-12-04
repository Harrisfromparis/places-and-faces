# Data sources

| File | What | Source | Licence |
|---|---|---|---|
| `data/ireland/counties.geojson` | 32 traditional counties, simplified (mapshaper 6%), with Irish names and province | [jonnymccullagh/ireland-counties-geojson](https://github.com/jonnymccullagh/ireland-counties-geojson), derived from OpenStreetMap | GPL-3.0 (file); © OpenStreetMap contributors, ODbL |
| `data/ireland/provinces.geojson` | 4 provinces, dissolved from the counties | as above | as above |
| `data/ireland/census.json` | County population, Census of Population 2022 (3 April 2022), table F1001; Northern Ireland total, Census 2021 | [CSO](https://data.cso.ie/table/F1001), [NISRA](https://www.nisra.gov.uk/census2021) | CC BY 4.0 (CSO); Open Government Licence (NISRA) |
| `data/ireland/towns.json` | 866 census towns with Census 2022 population (table SAP2022T9T1TOWN22) | CSO; positions from CSO 2011 settlement centroids ([conormag/ireland-maps](https://github.com/conormag/ireland-maps), MIT) or OpenStreetMap Nominatim | CC BY 4.0; MIT; ODbL |
| `data/ireland/gaeltacht.geojson` | Gaeltacht areas (statutory boundaries) | CSO via conormag/ireland-maps | MIT |
| `data/ireland/dioceses.geojson` | Catholic dioceses, Republic of Ireland part | CSO via conormag/ireland-maps | MIT |
| `data/ireland/nuts3.geojson` | NUTS 3 regions of the Republic (current classification), built by dissolving counties | derived from counties above | GPL-3.0 |
| Street map | Vector tiles and style | [OpenFreeMap](https://openfreemap.org), © OpenStreetMap contributors | ODbL |
| NI postcode lookup | Live lookup in the browser | [postcodes.io](https://postcodes.io) | OGL |

Notes

- Northern Ireland's Census 2021 is published by Local Government District, not by traditional county, so the six NI counties show no county population.
- Northern Ireland town populations are not included yet.
- Eircode search needs a licensed Eircode dataset and is not included.
- The 360° walk photos are by Hillyfield Productions; people, names, screens and notices are blurred. Owner and venue consent should be confirmed before wider publication.
- Homepage photo: [Reginald's Tower, Waterford](https://commons.wikimedia.org/wiki/File:Reginald%27s_Tower,_The_Quay,_Waterford_City,_Ireland.JPG) by Vadrefjord, CC BY-SA 4.0.

The code in this repository is MIT. Data files keep their own licences.
