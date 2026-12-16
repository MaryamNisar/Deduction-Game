#!/usr/bin/env python3
"""Check the static puzzle files with only the Python standard library."""
import argparse
import json
import re
import struct
from pathlib import Path


def require(condition, message):
    if not condition:
        raise ValueError(message)


def verify(path, targets):
    data = json.loads(path.read_text(encoding="utf-8"))
    words = data["words"]
    require(len(words) == len(set(words)) == 15000, "Expected 15,000 unique words")
    require(all(re.fullmatch("[a-z]+", w) for w in words), "Invalid word")
    rotation = data.get("rotation", {"days": 1})
    count = rotation["days"]
    require(1 <= count <= len(words), "Invalid day count")
    answers = [words[0]]
    unpack = struct.Struct("<15000H")
    expected = set(range(len(words)))
    for i in range(1, count):
        binary = path.parent / rotation["folder"] / f"{i}.bin"
        indices = unpack.unpack(binary.read_bytes())
        require(set(indices) == expected, f"Bad permutation on day {i}")
        answers.append(words[indices[0]])
    require(len(set(answers)) == count, "Duplicate answers")
    if targets:
        require(answers == targets.read_text(encoding="utf-8").lower().split(),
                "The answer order differs from the supplied targets")
    print(f"Verified {count} puzzle(s), each with {len(words):,} unique ranks.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path", type=Path, nargs="?", default=Path("puzzle_data.json"))
    parser.add_argument("--targets", type=Path, help="also verify answer order")
    args = parser.parse_args()
    verify(args.path, args.targets)
