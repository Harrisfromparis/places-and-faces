# Open accessibility data (draft 0.1)

Status: **draft for review**. Nothing here is an award or a published standard yet.

## What is exported

"Download accessibility data" on the Map of Ireland produces one JSON file listing every place in the directory. Each place follows the A11yJSON `PlaceInfo` envelope (https://a11yjson.org, MIT, Sozialhelden e.V.), so tools that read A11yJSON can read the core of it.

| Field | Meaning | Where it comes from |
|---|---|---|
| `geometry` | Position of the entrance | Directory entry |
| `properties.name`, `category`, `address.text` | What and where the place is | Directory entry |
| `properties.accessibility.accessibleWith.wheelchair` | Every destination in the venue can be reached step-free from the entrance | Worked out from the venue map |
| `properties.accessibility.partiallyAccessibleWith.wheelchair` | Some, not all, destinations can be reached step-free | Worked out from the venue map |
| `properties.accessibility.entrances[].isLevel` | The entrance is level (a ramp is reported as not level) | Venue map |
| `properties.accessibility.restrooms[].isAccessibleWithWheelchair` | One entry per accessible toilet on the map | Venue map |
| `properties.facesAndPlaces.facts` | Counts and readings A11yJSON has no confirmed field for: destinations, step-free reach, quiet rooms, seating, lift, floors, sound and light (0 to 5) | Venue map |
| `properties.facesAndPlaces.illustrative` / `surveyed` | Whether the venue is a sample or has been surveyed on site | Directory entry |

## To confirm before publishing

1. `address.text` and any further A11yJSON fields (sound, lighting, quiet areas) should be checked against the current A11yJSON specification. Only the fields in its published example were confirmed when this was written.
2. The licence the data is released under (for example CC BY 4.0) is a decision for Faces and Places.
3. Whether the audit criteria themselves are published. A venue's badge is a single award, given only when the standard is met; the criteria behind it are not written in this repository and are not invented here.

## What the data never claims

- It reports what the venue map records. It does not score, rank or award.
- A sample venue is always marked `illustrative: true`.
- Observations can change. The file carries the time it was generated.
