import json

with open("videos/test-james-th/work/timeline.json", encoding="utf-8") as f:
    tl = json.load(f)
with open("videos/test-james-th/work/edited-transcript.json", encoding="utf-8") as f:
    tr = json.load(f)

shots = {s["id"]: s for s in tl["shots"]}
words = tr["words"]

def find_word(w_text, after_ms=0):
    for w in words:
        if w["start"] >= after_ms and w_text.lower() in w["text"].lower():
            return w
    return None

print("=== SHOTS TIMELINE ===")
for s in tl["shots"]:
    print(f"{s['id']}: in={s['master_in_s']:.3f}s out={s['master_out_s']:.3f}s ({s['master_out_s'] - s['master_in_s']:.2f}s)")

print("\n=== WORDS TIMINGS ===")
for w in words:
    print(f"{w['start']/1000:>6.2f}s - {w['end']/1000:>6.2f}s: {w['text']}")
