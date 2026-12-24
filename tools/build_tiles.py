#!/usr/bin/env python3
"""Join gtadb.org's 256 px "day" JPEG tiles into 1024 px WebP tiles, packed into a few JSON files.

Usage: python3 tools/build_tiles.py PATH/TO/gtadb.org/maps/tiles/6/day tiles
Source: https://github.com/rolux/gtadb.org (CC BY 4.0). Tiles that are only open sea are skipped.
"""
import base64, collections, glob, json, os, sys
import cv2
import numpy as np

SEA = (176, 144, 47)  # BGR of rgb(47,144,176), the source map's sea colour
src, out = sys.argv[1], sys.argv[2]
BLOCK = {0: 9, 1: 9, 2: 9, 3: 4, 4: 5, 5: 5}  # tiles per pack side at each zoom
index = {}
os.makedirs(out, exist_ok=True)
for z in range(6):
    groups = {}
    for f in glob.glob(f"{src}/{z}/*.jpg"):
        _, y, x = map(int, os.path.basename(f)[:-4].split(","))
        groups.setdefault((x // 4, y // 4), []).append((x % 4, y % 4, f))
    packs, n = collections.defaultdict(dict), BLOCK[z]
    for (tx, ty), parts in sorted(groups.items()):
        img = np.full((1024, 1024, 3), SEA, np.uint8)
        for x, y, f in parts:
            img[y*256:(y+1)*256, x*256:(x+1)*256] = cv2.imread(f)
        if np.abs(img.astype(np.int16) - SEA).max() < 14:
            continue
        ok, webp = cv2.imencode(".webp", img, [cv2.IMWRITE_WEBP_QUALITY, 82])
        packs[f"{tx // n}_{ty // n}"][f"{tx}_{ty}"] = base64.b64encode(webp.tobytes()).decode()
    for name, tiles in packs.items():
        with open(f"{out}/{z}_{name}.json", "w") as f:
            f.write("{\n" + ",\n".join(f'"{k}":"{v}"' for k, v in tiles.items()) + "\n}\n")
    index[z] = {"block": n, "packs": sorted(packs)}
    print(z, sum(map(len, packs.values())), "tiles in", len(packs), "packs")
json.dump(index, open(f"{out}/index.json", "w"), separators=(",", ":"))
