#!/usr/bin/env python3
"""
Word Counter & Script Duration Auditor for AI Video Pipeline & Re-Writer Skill.

Counts words, paragraphs, estimated spoken runtime across multiple reading paces
(130, 140, 150 WPM), and optionally audits compliance with Writing DNA rules:
- Target runtime/word budget evaluation (e.g. 10-12 minutes = 1400-1800 words)
- Banned AI words & phrases detection
- Formatting rule verification (no markdown headers, no bullets, no stage brackets)
"""

import sys
import os
import re
import argparse
import json
from typing import Dict, List, Any, Optional, Tuple

BANNED_AI_WORDS = [
    "delve", "game-changer", "tapestry", "unlock", "testament",
    "realm", "beacon", "pinnacle", "demystify", "foster",
    "cornerstone", "crucial", "paramount"
]

BANNED_AI_PHRASES = [
    "in today's fast-paced world",
    "it's not just a",
    "mastering the art of",
    "let's dive right in",
    "embark on a journey",
    "in this video",
    "today we're going to talk about",
    "welcome back to"
]

def parse_target_duration(target_str: str) -> Optional[Tuple[float, float, int, int]]:
    """
    Parses strings like '10-12', '10-12m', '10-12min', '8', '5m', '15 minutes'.
    Returns (min_minutes, max_minutes, min_words, max_words).
    Using baseline range 130-150 WPM (or ~140 WPM average).
    """
    if not target_str:
        return None
    
    clean = target_str.lower().replace("minutes", "").replace("minute", "").replace("min", "").replace("m", "").strip()
    
    if "-" in clean:
        parts = clean.split("-")
        try:
            min_m = float(parts[0].strip())
            max_m = float(parts[1].strip())
            min_w = int(min_m * 130) if min_m != 10 or max_m != 12 else 1400
            max_w = int(max_m * 150) if min_m != 10 or max_m != 12 else 1800
            return (min_m, max_m, min_w, max_w)
        except ValueError:
            return None
    else:
        try:
            val = float(clean)
            min_w = int(val * 130)
            max_w = int(val * 150)
            return (val, val, min_w, max_w)
        except ValueError:
            return None

def format_time(seconds: float) -> str:
    mins = int(seconds // 60)
    secs = int(seconds % 60)
    return f"{mins:02d}:{secs:02d}"

def analyze_script(text: str, target: Optional[str] = None, audit: bool = False) -> Dict[str, Any]:
    raw_text = text.strip()
    if not raw_text:
        return {
            "error": "Input text is empty."
        }

    paragraphs = [p.strip() for p in re.split(r'\n\s*\n', raw_text) if p.strip()]
    lines = [line.strip() for line in raw_text.splitlines() if line.strip()]
    
    # Word tokenization
    words = re.findall(r'\b[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*(?:\'[A-Za-z0-9]+)?\b', raw_text)
    word_count = len(words)
    
    char_count = len(raw_text)
    char_count_no_spaces = len(re.sub(r'\s+', '', raw_text))

    # Spoken time estimates:
    # Calm/deliberate: 130 wpm
    # Standard conversational: 140 wpm
    # Fast/energetic: 150 wpm
    time_130 = (word_count / 130.0) * 60
    time_140 = (word_count / 140.0) * 60
    time_150 = (word_count / 150.0) * 60

    result: Dict[str, Any] = {
        "word_count": word_count,
        "character_count": char_count,
        "character_count_no_spaces": char_count_no_spaces,
        "paragraph_count": len(paragraphs),
        "line_count": len(lines),
        "spoken_duration": {
            "calm_130_wpm": {
                "minutes_decimal": round(word_count / 130.0, 2),
                "formatted": format_time(time_130)
            },
            "standard_140_wpm": {
                "minutes_decimal": round(word_count / 140.0, 2),
                "formatted": format_time(time_140)
            },
            "brisk_150_wpm": {
                "minutes_decimal": round(word_count / 150.0, 2),
                "formatted": format_time(time_150)
            }
        }
    }

    # Target duration evaluation
    parsed_target = parse_target_duration(target) if target else parse_target_duration("10-12m")
    if parsed_target:
        min_m, max_m, min_w, max_w = parsed_target
        status = "IN_RANGE"
        diff = 0
        if word_count < min_w:
            status = "UNDER_BUDGET"
            diff = word_count - min_w
        elif word_count > max_w:
            status = "OVER_BUDGET"
            diff = word_count - max_w

        result["target_analysis"] = {
            "target_duration_minutes": f"{min_m}-{max_m}" if min_m != max_m else str(min_m),
            "target_word_range": f"{min_w}-{max_w}",
            "status": status,
            "word_difference": diff,
            "status_message": (
                f"Perfect! Within budget ({min_w}-{max_w} words)." if status == "IN_RANGE"
                else f"Under budget by {abs(diff)} words. Target is {min_w}-{max_w} words." if status == "UNDER_BUDGET"
                else f"Over budget by {diff} words. Target is {min_w}-{max_w} words."
            )
        }

    # Audit checks
    if audit or True:
        text_lower = raw_text.lower()
        found_banned_words = [w for w in BANNED_AI_WORDS if re.search(r'\b' + re.escape(w) + r'\b', text_lower)]
        found_banned_phrases = [p for p in BANNED_AI_PHRASES if p in text_lower]

        # Formatting violations
        formatting_issues = []
        for i, line in enumerate(lines, 1):
            if re.match(r'^#{1,6}\s+', line):
                formatting_issues.append(f"Markdown heading detected on line {i}: '{line[:40]}...'")
            elif re.match(r'^[\*\-\+]\s+', line):
                formatting_issues.append(f"Bullet point detected on line {i}: '{line[:40]}...'")
            elif re.match(r'^\d+\.\s+', line):
                formatting_issues.append(f"Numbered list detected on line {i}: '{line[:40]}...'")
            elif re.search(r'\[(Music|SFX|Pause|Sound effect|Laughter)\]', line, re.IGNORECASE):
                formatting_issues.append(f"Stage direction/bracket detected on line {i}: '{line[:40]}...'")
            elif re.search(r'\(\d{1,2}:\d{2}(?:\s*-\s*\d{1,2}:\d{2})?\)', line):
                formatting_issues.append(f"Timestamp detected on line {i}: '{line[:40]}...'")

        result["audit"] = {
            "compliant": len(found_banned_words) == 0 and len(found_banned_phrases) == 0 and len(formatting_issues) == 0,
            "banned_ai_words_found": found_banned_words,
            "banned_phrases_found": found_banned_phrases,
            "formatting_issues": formatting_issues
        }

    return result

def print_cli_report(res: Dict[str, Any]):
    if "error" in res:
        print(f"Error: {res['error']}", file=sys.stderr)
        return

    words = res["word_count"]
    paras = res["paragraph_count"]
    dur = res["spoken_duration"]
    target = res.get("target_analysis")
    audit = res.get("audit")

    print("\n" + "=" * 60)
    print("        SCRIPT WORD COUNT & DURATION REPORT")
    print("=" * 60)
    print(f"  - Total Words:        {words:,}")
    print(f"  - Total Paragraphs:   {paras:,}")
    print(f"  - Total Characters:   {res['character_count']:,} ({res['character_count_no_spaces']:,} without spaces)")
    print("-" * 60)
    print("  ESTIMATED SPOKEN RUNTIME:")
    print(f"    - Calm Pace (130 WPM):      ~{dur['calm_130_wpm']['formatted']}  ({dur['calm_130_wpm']['minutes_decimal']} min)")
    print(f"    - Standard Pace (140 WPM):  ~{dur['standard_140_wpm']['formatted']}  ({dur['standard_140_wpm']['minutes_decimal']} min)")
    print(f"    - Brisk Pace (150 WPM):     ~{dur['brisk_150_wpm']['formatted']}  ({dur['brisk_150_wpm']['minutes_decimal']} min)")

    if target:
        print("-" * 60)
        print("  TARGET DURATION EVALUATION:")
        print(f"    - Target Window:    {target['target_duration_minutes']} minutes ({target['target_word_range']} words)")
        print(f"    - Status:           [{target['status']}] {target['status_message']}")

    if audit:
        print("-" * 60)
        print("  WRITING DNA & FORMATTING AUDIT:")
        if audit["compliant"]:
            print("    [PASS] Clean output! No banned AI vocabulary, headers, bullets, or brackets.")
        else:
            if audit["banned_ai_words_found"]:
                print(f"    [FAIL] Banned AI words detected: {', '.join(audit['banned_ai_words_found'])}")
            if audit["banned_phrases_found"]:
                print(f"    [FAIL] Banned AI phrases detected: {', '.join(audit['banned_phrases_found'])}")
            if audit["formatting_issues"]:
                print(f"    [FAIL] Formatting issues ({len(audit['formatting_issues'])}):")
                for issue in audit["formatting_issues"][:5]:
                    print(f"      - {issue}")
                if len(audit["formatting_issues"]) > 5:
                    print(f"      ... and {len(audit['formatting_issues']) - 5} more.")

    print("=" * 60 + "\n")

def main():
    parser = argparse.ArgumentParser(description="Count words and audit script duration for video creation pipelines.")
    parser.add_argument("input", nargs="?", default=None, help="Input script file path, or raw text string if file does not exist.")
    parser.add_argument("-f", "--file", help="Specify script file path directly.")
    parser.add_argument("-t", "--target", default="10-12m", help="Target duration (e.g., '10-12m', '8m', '15m'). Default: '10-12m'.")
    parser.add_argument("-a", "--audit", action="store_true", help="Run full Writing DNA & formatting compliance audit.")
    parser.add_argument("--json", action="store_true", help="Output results in structured JSON.")

    args = parser.parse_args()

    text_to_analyze = ""

    if args.file:
        if not os.path.exists(args.file):
            print(f"Error: Specified file not found: {args.file}", file=sys.stderr)
            sys.exit(1)
        with open(args.file, "r", encoding="utf-8") as f:
            text_to_analyze = f.read()
    elif args.input:
        if os.path.exists(args.input):
            with open(args.input, "r", encoding="utf-8") as f:
                text_to_analyze = f.read()
        else:
            text_to_analyze = args.input
    elif not sys.stdin.isatty():
        text_to_analyze = sys.stdin.read()
    else:
        parser.print_help()
        sys.exit(0)

    result = analyze_script(text_to_analyze, target=args.target, audit=args.audit)

    if args.json:
        print(json.dumps(result, indent=2))
    else:
        print_cli_report(result)

if __name__ == "__main__":
    main()
