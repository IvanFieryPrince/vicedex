#!/usr/bin/env python3
"""Turn gtadb.org's map/data/6/landmarks.json into the smaller list ViceDex uses.

Usage: python3 tools/build_landmarks.py PATH/TO/landmarks.json data/landmarks.json
Source: https://github.com/rolux/gtadb.org (CC BY 4.0).
Changes: unnamed and unplaced records removed, coordinates rounded, categories regrouped,
real-world addresses and contributor details left out.
"""
import collections, json, re, sys

# First match wins. Tags come from gtadb.org; words are looked for in the name.
CATS = [
    ("guns", "guns", r"\bgun|ammu|firearm|black eagle"),
    ("money", "bank jewels pawn loans", r"\bbank\b|jewel|joyer|pawn|empeñ|check cash"),
    ("vehicles", "gas modshop garage paynspray carwash racetrack", r"\bauto\b|garage|\btire|\bgas\b|motors|junkyard|car wash"),
    ("food", "food bar restaurant fastfood streetfood deli ice beer liquor", r"restaurant|\bbar\b|grill|cafe|café|pizza|burger|diner|liquor|coffee|bakery|kitchen|tavern|taco"),
    ("shops", "clothes shoes casual formal thrift convenience electronics souvenirs retail hair tattoos", r"\bstore\b|\bshop\b|market|\bmall\b|pharmacy|salon|boutique|supermarket|outlet"),
    ("stay", "hotel safehouse", r"hotel|motel|\binn\b|\bresort|rv park"),
    ("transport", "airport train metro metromover transportation marina", r"airport|station\b|marina|airfield|\bbridge|\bport\b|\bdock"),
    ("public", "police hospital government public utilities", r"police|sheriff|hospital|fire station|city hall|library|school|church|post office|court"),
    ("leisure", "leisure gym sports park events", r"\bpark\b|beach|golf|stadium|arena|club\b|theat|museum|cinema|\bgym\b"),
    ("nature", "natural", r"\blake\b|\bkey\b|swamp|island|spring|river|mount"),
    ("sights", "landmark sculpture curiosity", r"tower|statue|monument|lighthouse|mural"),
    ("industry", "industrial construction", r"warehouse|factory|industr|storage|plant\b|shipping"),
    ("homes", "residential", r"condomin|apartment|residence|mansion|\bhouse\b|villas?\b"),
]

def category(name, tags):
    tags = {t.lstrip("#") for t in tags}
    for cat, words, _ in CATS:
        if tags & set(words.split()):
            return cat
    for cat, _, rx in CATS:
        if re.search(rx, name, re.I):
            return cat
    return "other"

out = []
for lid, r in json.load(open(sys.argv[1], encoding="utf-8")).items():
    name, xy, tags = r[0], r[1], r[6] or []
    head, _, place = name.partition(", ")
    head = head.lstrip("_ ")
    if not xy or len(xy) != 2 or not re.search(r"\w", head) or "//may-not-exist" in tags:
        continue
    out.append([lid, head, place, round(xy[0]), round(xy[1]), category(head, tags)])
with open(sys.argv[2], "w", encoding="utf-8") as f:
    f.write("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in out) + "\n]\n")
print(len(out), collections.Counter(r[5] for r in out))
