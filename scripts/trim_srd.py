import json, sys, re
src = sys.argv[1]; out = sys.argv[2]
L = lambda f: json.load(open(f"{src}/{f}"))
def j(x): return "\n".join(x) if isinstance(x, list) else (x or "")
def feet(v):
    m = re.search(r"(\d+)", str(v)); return int(m.group(1)) if m else 0
mons = []
for m in L("5e-SRD-Monsters.json"):
    sp = ", ".join(f"{k} {v}" if k != "walk" else v for k, v in m.get("speed", {}).items() if isinstance(v, str))
    profs = [f"{p['proficiency']['name'].replace('Saving Throw: ','Save ').replace('Skill: ','')} +{p['value']}" for p in m.get("proficiencies", [])]
    sens = ", ".join(f"{k.replace('_',' ')} {v}" for k, v in m.get("senses", {}).items())
    ab = lambda k: [{"name": a["name"], "desc": a.get("desc", "")} for a in m.get(k, [])]
    mons.append({"id": "srd-m-" + m["index"], "name": m["name"], "size": m["size"], "type": m["type"],
        "alignment": m.get("alignment", ""), "ac": m["armor_class"][0]["value"] if m.get("armor_class") else 10,
        "hp": m["hit_points"], "hitDice": m.get("hit_points_roll", m.get("hit_dice", "")), "speed": sp,
        "str": m["strength"], "dex": m["dexterity"], "con": m["constitution"], "int": m["intelligence"], "wis": m["wisdom"], "cha": m["charisma"],
        "proficiencies": ", ".join(profs), "resistances": ", ".join(m.get("damage_resistances", [])),
        "immunities": ", ".join(m.get("damage_immunities", [])), "vulnerabilities": ", ".join(m.get("damage_vulnerabilities", [])),
        "conditionImmunities": ", ".join(c["name"] for c in m.get("condition_immunities", [])),
        "senses": sens, "languages": m.get("languages", ""), "cr": m["challenge_rating"], "xp": m.get("xp", 0),
        "traits": ab("special_abilities"), "actions": ab("actions"), "legendaryActions": ab("legendary_actions"),
        "reactions": ab("reactions"), "source": "SRD 5.1"})
spells = []
for s in L("5e-SRD-Spells.json"):
    area = s.get("area_of_effect")
    spells.append({"id": "srd-s-" + s["index"], "name": s["name"], "level": s["level"], "school": s["school"]["name"],
        "castingTime": s["casting_time"], "range": s["range"], "components": ", ".join(s.get("components", [])) + (f" ({s['material']})" if s.get("material") else ""),
        "duration": s["duration"], "concentration": s["concentration"], "ritual": s["ritual"], "desc": j(s["desc"]),
        "higherLevel": j(s.get("higher_level", [])), "area": {"type": area["type"], "size": area["size"]} if area else None,
        "classes": [c["name"] for c in s.get("classes", [])], "source": "SRD 5.1"})
items = []
for e in L("5e-SRD-Equipment.json"):
    cost = e.get("cost"); dmg = e.get("damage")
    desc = j(e.get("desc", []))
    if e.get("properties"): desc = (desc + "\nProperties: " + ", ".join(p["name"] for p in e["properties"])).strip()
    items.append({"id": "srd-i-" + e["index"], "name": e["name"], "category": e["equipment_category"]["name"], "rarity": "Common",
        "magic": False, "attunement": False, "desc": desc, "cost": f"{cost['quantity']} {cost['unit']}" if cost else "",
        "weight": e.get("weight", 0), "damage": f"{dmg['damage_dice']} {dmg['damage_type']['name']}" if dmg and dmg.get("damage_type") else "",
        "ac": (e.get("armor_class") or {}).get("base"), "source": "SRD 5.1"})
for e in L("5e-SRD-Magic-Items.json"):
    if e.get("variant"): continue
    d = e.get("desc", []); first = d[0] if d else ""
    items.append({"id": "srd-i-" + e["index"], "name": e["name"], "category": e["equipment_category"]["name"], "rarity": e.get("rarity", {}).get("name", "Varies"),
        "magic": True, "attunement": "requires attunement" in first.lower(), "desc": j(d[1:]) if len(d) > 1 else first, "subtitle": first,
        "cost": "", "weight": 0, "damage": "", "ac": None, "source": "SRD 5.1"})
conds = [{"id": "srd-c-" + c["index"], "name": c["name"], "desc": j(c["desc"])} for c in L("5e-SRD-Conditions.json")]
for name, data in [("monsters", mons), ("spells", spells), ("items", items), ("conditions", conds)]:
    json.dump(data, open(f"{out}/{name}.json", "w"), separators=(",", ":"))
    print(name, len(data))
