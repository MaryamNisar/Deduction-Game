#!/usr/bin/env python3
"""Build one ranked puzzle or a rotating set of puzzles for static hosting."""

import argparse
import hashlib
import json
import re
from pathlib import Path

import numpy as np
from gensim.models import KeyedVectors

ROOT = Path(__file__).resolve().parent
SIZE = 15_000
MODEL = "glove-wiki-gigaword-100"


def read_words(path: Path) -> list[str]:
    return path.read_text(encoding="utf-8").lower().split()


def validate(words: list[str], label: str) -> None:
    if not words or len(set(words)) != len(words):
        raise ValueError(f"{label} must be nonempty and contain no duplicates.")
    invalid = [w for w in words if not re.fullmatch("[a-z]+", w)]
    if invalid:
        raise ValueError(f"Expected single English words. Check {invalid[:5]}")


def load_vectors(path: Path | None) -> KeyedVectors:
    if path:
        # The gensim-data .gz release already has a word2vec header.
        return KeyedVectors.load_word2vec_format(str(path), binary=False)
    import gensim.downloader as api

    return api.load(MODEL)


def rank_words(model: KeyedVectors, words: list[str], targets: list[str]) -> np.ndarray:
    """Each output row lists vocabulary indices from rank 1 to rank 15,000."""
    missing = [w for w in words if w not in model]
    if missing:
        raise ValueError(f"{len(missing)} words missing from model, e.g. {missing[:5]}")
    vectors = np.array([model[word] for word in words], dtype=np.float64)
    norms = np.linalg.norm(vectors, axis=1, keepdims=True)
    if not np.isfinite(norms).all() or (norms == 0).any():
        raise ValueError("Invalid or zero-length embedding.")
    vectors /= norms
    lookup = {word: i for i, word in enumerate(words)}
    orders = np.empty((len(targets), len(words)), dtype=np.uint16)
    # Bound peak memory for long schedules. Unit-vector dot products equal cosines.
    for start in range(0, len(targets), 64):
        ids = [lookup[w] for w in targets[start:start + 64]]
        scores = vectors[ids] @ vectors.T
        scores[np.arange(len(ids)), ids] = np.inf  # Guarantee #1 even for identical vectors.
        orders[start:start + len(ids)] = np.argsort(-scores, kind="stable")
    return orders


def export(output: Path, words: list[str], orders: np.ndarray) -> None:
    """The JSON is playable alone. Other days encode indices into its word list."""
    output.parent.mkdir(parents=True, exist_ok=True)
    ranked = [words[i] for i in orders[0]]
    data = {"words": ranked}
    if len(orders) > 1:
        # Invert day zero's permutation, then translate each other day's indices.
        inverse = np.argsort(orders[0])
        daily = inverse[orders[1:]].astype("<u2")
        digest = hashlib.sha256("\n".join(ranked).encode())
        digest.update(daily.tobytes())
        folder = "daily-" + digest.hexdigest()[:12]
        directory = output.parent / folder
        directory.mkdir(exist_ok=True)
        for day, indices in enumerate(daily, 1):
            (directory / f"{day}.bin").write_bytes(indices.tobytes())
        data["rotation"] = {"days": len(orders), "folder": folder}
    output.write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("secret", nargs="?", help="one target word")
    source.add_argument("--targets", type=Path, help="one target per line for daily rotation")
    parser.add_argument("--vocabulary", type=Path, default=ROOT / "vocabulary.txt")
    parser.add_argument("--output", type=Path, default=ROOT / "puzzle_data.json")
    parser.add_argument("--vectors", type=Path, help="local GloVe in word2vec text format (.gz OK)")
    args = parser.parse_args()
    try:
        words = read_words(args.vocabulary)
        targets = read_words(args.targets) if args.targets else [args.secret.strip().lower()]
        validate(words, "Vocabulary")
        validate(targets, "Targets")
        if len(words) != SIZE:
            raise ValueError(f"Expected exactly {SIZE:,} vocabulary words.")
        missing = set(targets).difference(words)
        if missing:
            raise ValueError(f"Replace a vocabulary entry for each missing target: {sorted(missing)}")
        print(f"Loading {args.vectors or MODEL} ...", flush=True)
        orders = rank_words(load_vectors(args.vectors), sorted(words), targets)
        export(args.output, sorted(words), orders)
        print(f"Wrote {len(targets)} puzzle(s) of {SIZE:,} words to {args.output}")
    except (OSError, ValueError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
