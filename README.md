# ViceDex

Map, safe codes and mission tracker. An unofficial fan-made companion for GTA VI.

**Open the app:** https://ivanfieryprince.github.io/vicedex/

Made by [Ivan Balendra](https://github.com/IvanFieryPrince), built with Claude.

- Interactive "day" map with 3,337 named landmarks in 14 groups, each with its own icon
- Encounters: 11 unique animals, 14 animal encounters and 26 stranger encounters, with steps and places
- Mission guide: 91 story missions, 15 story tasks, 24 optional missions and 71 Strangers and Freaks and secret missions, with step-by-step walkthroughs, tips, places on the map, progress, and warnings for missions that can be missed
- 26 starter safe and door codes, each marked "not tested" until someone confirms it in the game
- Found tracking for codes and places
- Forms to add, edit and delete entries, with a position chosen on the map
- JSON backup, import with merge or replace, and Undo
- Installs on a phone or computer and works offline

There is no account and no server. Your data stays in your browser.

## Run it on your computer

    python3 -m http.server 8000

Open http://localhost:8000. Opening `index.html` directly does not work, because browsers block the data files.

## Publish on GitHub Pages

1. Put these files in the root of a public repository.
2. Open **Settings**, then **Pages**.
3. Under **Source**, choose **Deploy from a branch**. Choose **main** and **/ (root)**, then **Save**.

## Update the public codes

1. In the app, open **Backup** and select **Export codes.json**.
2. Replace `data/codes.json` with that file and commit.

The file does not contain your found marks.

## Files

| Path | Holds |
|---|---|
| `index.html`, `css/`, `js/app.js` | The app |
| `js/store.js` | Data rules: checking, merging, export. Tested by `node --test` |
| `data/codes.json` | Codes that everyone sees |
| `js/icons.js` | Map icons, drawn for ViceDex |
| `data/missions.json` | Missions: order, chapter, character, notes, warnings |
| `data/guides.json` | Walkthrough steps, choices and rewards, written for ViceDex |
| `data/landmarks.json` | Landmarks: id, name, place, x, y, group |
| `tiles/` | Map images, packed into JSON files |
| `sw.js`, `manifest.webmanifest` | Offline use and installing |
| `tools/` | Scripts that rebuild `tiles/` and `data/landmarks.json` from gtadb.org |

## Credits and licences

- Code: MIT, see `LICENSE`.
- GTA VI Landmarks Data (CC BY 4.0): https://map.gtadb.org
- GTA VI Map Tiles (CC BY 4.0): https://map.gtadb.org
  By gtadb.org and all contributors. Changes: tiles joined, converted to WebP and packed; open-sea tiles removed; landmarks filtered, shortened, rounded and regrouped. `tiles/` and `data/landmarks.json` stay under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Leaflet 1.9.4: BSD 2-Clause, see `vendor/leaflet/LICENSE`.
- Gabarito typeface: SIL Open Font License, see `fonts/OFL.txt`.

The starter codes were compared across public guides from gtasix.org, gtadb.net and talkesport.com. The descriptions were written for ViceDex.

Mission names, order and deadlines were compared across public guides from powerpyx.com, gtascoop.com, outputlag.com, gtabites.com, xd.deals, gta6map.io, gamerant.com, vice.com, gtabase.com, conquestcapped.com, gtaculture.com, metaforge.app, gta6ops.com, guzz.in, gta.tech4gamers.com, a Steam community guide and gta6communitywiki.com. The notes were written for ViceDex.

ViceDex is not affiliated with or endorsed by Rockstar Games or Take-Two Interactive. Game names belong to their owners.
