import json

cat_path = "media/library/sfx/catalog.json"
with open(cat_path, "r", encoding="utf-8") as f:
    catalog = json.load(f)

used_ids = {
    "whoosh-soft", "pop-reveal", "ui-send", "trap-snap", "riser-soft",
    "stamp-hit", "ui-click-soft", "impact-soft", "ui-toggle-on",
    "chime-reward", "whoosh-reverse", "chime-magic"
}

project_id = "test-james-th"
updated_count = 0

for clip in catalog.get("clips", []):
    if clip.get("id") in used_ids:
        used_in = clip.get("used_in", [])
        if project_id not in used_in:
            used_in.append(project_id)
            clip["used_in"] = used_in
            updated_count += 1

with open(cat_path, "w", encoding="utf-8") as f:
    json.dump(catalog, f, indent=2)

print(f"Updated used_in for {updated_count} clips in {cat_path}")
