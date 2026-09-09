import json
import os

candidates = [
    # 1. P1
    {
        "shot": "P1MagneticParadox",
        "local_f": 0,
        "cue": "Cutaway entrance into P1 Magnetic Paradox",
        "note": "smooth visual transition",
        "sfx_id": "whoosh-soft",
        "gain_db": -3,
    },
    {
        "shot": "P1MagneticParadox",
        "local_f": 134,
        "cue": "Highlight wipe completes on 'saying the least?'",
        "note": "emphasis on core premise",
        "sfx_id": "pop-reveal",
        "gain_db": 1,
    },
    # 2. P2
    {
        "shot": "P2ChatterTrap",
        "local_f": 0,
        "cue": "Cutaway entrance into P2 Chatter Trap",
        "note": "scene transition after bridge",
        "sfx_id": "whoosh-soft",
        "gain_db": -3,
    },
    {
        "shot": "P2ChatterTrap",
        "local_f": 49,
        "cue": "Chat bubble 2 pops 'fill every pause'",
        "note": "escalating message stack",
        "sfx_id": "ui-send",
        "gain_db": -2,
        "optional": True
    },
    {
        "shot": "P2ChatterTrap",
        "local_f": 105,
        "cue": "Audience exit warning alert card pops on 'exit'",
        "note": "sharp warning snap",
        "sfx_id": "trap-snap",
        "gain_db": 2,
    },
    # 3. P3
    {
        "shot": "P3WeightOfSilence",
        "local_f": 0,
        "cue": "Cutaway into P3 Weight of Silence",
        "note": "scene transition after 'Here's the truth'",
        "sfx_id": "whoosh-soft",
        "gain_db": -3,
    },
    {
        "shot": "P3WeightOfSilence",
        "local_f": 85,
        "cue": "Riser building into COMMANDS RESPECT stamp (HERO MOMENT)",
        "note": "anticipation swell leading to drop",
        "sfx_id": "riser-soft",
        "gain_db": 1,
    },
    {
        "shot": "P3WeightOfSilence",
        "local_f": 123,
        "cue": "'COMMANDS RESPECT' victory stamp drops on 'shut up'",
        "note": "heavy affirmative impact",
        "sfx_id": "stamp-hit",
        "gain_db": 3,
    },
    # 4. P4
    {
        "shot": "P4SubtractionFormula",
        "local_f": 53,
        "cue": "Addition crossed out on 'isn't about addition'",
        "note": "formula negation snap",
        "sfx_id": "ui-click-soft",
        "gain_db": -2,
        "optional": True
    },
    {
        "shot": "P4SubtractionFormula",
        "local_f": 92,
        "cue": "Subtraction card illuminates on 'subtraction'",
        "note": "clean reveal",
        "sfx_id": "pop-reveal",
        "gain_db": 2,
    },
    # 5. P5
    {
        "shot": "P5Principle4Tease",
        "local_f": 22,
        "cue": "Principle 4 locked badge card reveal",
        "note": "solid teaser impact",
        "sfx_id": "impact-soft",
        "gain_db": 1,
    },
    # 6. P6
    {
        "shot": "P6LeanInQuestion",
        "local_f": 0,
        "cue": "Cutaway into P6 Lean-In Question",
        "note": "question transition",
        "sfx_id": "whoosh-soft",
        "gain_db": -3,
        "optional": True
    },
    # 7. P7
    {
        "shot": "P7Phrase1Flip",
        "local_f": 52,
        "cue": "Quote card lands on 'Tell me more about that'",
        "note": "unlock phrase reveal",
        "sfx_id": "pop-reveal",
        "gain_db": 1,
    },
    {
        "shot": "P7Phrase1Flip",
        "local_f": 108,
        "cue": "Conversation meter flips dynamically on 'flips the script'",
        "note": "signature toggle flip",
        "sfx_id": "ui-toggle-on",
        "gain_db": 2,
    },
    {
        "shot": "P7Phrase1Flip",
        "local_f": 238,
        "cue": "'You hold attention' badge lights on 'hold the attention'",
        "note": "reward chime",
        "sfx_id": "chime-reward",
        "gain_db": 0,
    },
    # 8. P8
    {
        "shot": "P8SilenceHang",
        "local_f": 84,
        "cue": "Mistake banner pops on 'They jump right back in'",
        "note": "caution snap",
        "sfx_id": "trap-snap",
        "gain_db": 1,
    },
    {
        "shot": "P8SilenceHang",
        "local_f": 163,
        "cue": "Teal card 'LET THE SILENCE HANG' reveals & waveform flatlines",
        "note": "air suction / silence fall",
        "sfx_id": "whoosh-reverse",
        "gain_db": 0,
    },
    # 9. P9
    {
        "shot": "P9CommandAndSubscribe",
        "local_f": 142,
        "cue": "Mindset crown scales up on 'commanding it'",
        "note": "authority impact",
        "sfx_id": "impact-soft",
        "gain_db": 2,
    },
    {
        "shot": "P9CommandAndSubscribe",
        "local_f": 182,
        "cue": "Subscribe banner pops & notification bell rings",
        "note": "closing payoff / subscribe chime",
        "sfx_id": "chime-magic",
        "gain_db": 1,
    }
]

with open("videos/test-james-th/work/timeline.json", encoding="utf-8") as f:
    tl = json.load(f)
shots = {s["id"]: s for s in tl["shots"]}

events = []
missing_files = []

for c in candidates:
    shot = shots[c["shot"]]
    at_s = round(shot["master_in_s"] + c["local_f"] / 30.0, 2)
    ev = {
        "at_s": at_s,
        "sfx_id": c["sfx_id"],
        "gain_db": c["gain_db"],
        "shot": c["shot"],
        "cue": c["cue"],
        "note": c["note"]
    }
    if c.get("optional"):
        ev["optional"] = True
    events.append(ev)
    
    clip_path = os.path.join("media", "library", "sfx", "clips", f"{c['sfx_id']}.mp3")
    if not os.path.exists(clip_path):
        missing_files.append(c["sfx_id"])

events.sort(key=lambda e: e["at_s"])

plan = {
    "master": "videos/test-james-th/output/master-tight-h264.mp4",
    "master_fps": 25,
    "catalog": "media/library/sfx/catalog.json",
    "render": {
        "preview": "videos/test-james-th/output/test-james-th-preview.mp4",
        "out": "videos/test-james-th/output/test-james-th-sfx.mp4",
        "end_s": 54.528,
        "duck": True
    },
    "events": events
}

with open("videos/test-james-th/work/sfx-plan.json", "w", encoding="utf-8") as f:
    json.dump(plan, f, indent=2)

print("sfx-plan.json written successfully!")
print(f"Total events: {len(events)} (Optional: {sum(1 for e in events if e.get('optional'))})")
if missing_files:
    print("MISSING FILES:", missing_files)
else:
    print("All referenced sound clips exist in media/library/sfx/clips/!")
