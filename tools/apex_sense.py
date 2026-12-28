"""Weigh the words that stand for each passage, once, so that a search by meaning needs no model afterwards.

A learned sparse encoder reads every passage and gives it weighted words, some of which the passage never says: a page on
syncope is found by "fainted". Only the passages need the model. A question is cut into the same vocabulary and looked
up, so the iPad runs no model at all (Geng and others, arXiv 2411.04403).

    python -m tools.apex_sense Braunwald-book.json Braunwald-book-sense.json --download

The model runs on this computer from files already downloaded. Nothing of the book is sent anywhere.
"""
import argparse
import base64
import json
import os
from pathlib import Path
import sys

from .apex_book import FORMAT
from .apex_chroma import IndexProblem

os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")

MODEL = "opensearch-project/opensearch-neural-sparse-encoding-doc-v3-distill"
REVISION = "babf71f3c48695e2e53a978208e8aba48335e3c0"
WINDOW, STEP, TAIL = 1700, 1500, 200                       # characters; the model reads 512 word pieces at most
KEEP = 160                                                 # words kept for each passage


def windows(data):
    """(passage, text) pairs. A long table is read in overlapping parts, each under its heading."""
    for i, p in enumerate(data["passages"]):
        head = f"{data['chapters'][p[0]].split('. ', 1)[-1]}. {data['sections'][p[1]]}. "
        for at in range(0, max(1, len(p[6]) - TAIL), STEP):
            yield i, head + p[6][at:at + WINDOW]


def _varint(n):
    out = bytearray()
    while n > 127:
        out.append(n & 127 | 128)
        n >>= 7
    out.append(n)
    return bytes(out)


def pack(found, vocabulary, weights, *, keep=KEEP):
    """The words as the app reads them.

    found maps a passage to {word position: weight}. Each word gets the passages it stands for, as the step from the
    passage before and a weight from 1 to 255. Words that no question can use are left out of the lists, not of the
    vocabulary: a question must be cut the same way as the passages were.
    """
    top = max(v for e in found.values() for v in e.values())
    lists = {}
    for i in sorted(found):
        best = sorted(found[i].items(), key=lambda e: (-e[1] * weights[e[0]], e[0]))[:keep]
        for word, value in best:
            level = round(value / top * 255)
            if level and weights[word] > 0:
                lists.setdefault(word, []).append((i, level))
    packed = []
    for word in range(len(vocabulary)):
        last, out = 0, bytearray()
        for i, level in lists.get(word, ()):
            out += _varint(i - last)
            out.append(level)
            last = i
        packed.append(base64.b64encode(bytes(out)).decode())
    return dict(words=list(vocabulary), weights=[round(w * 100) for w in weights], lists=packed)


class Encoder:
    def __init__(self, *, download=False):
        import torch
        import transformers
        from huggingface_hub import hf_hub_download
        transformers.logging.set_verbosity_error()
        options = dict(revision=REVISION, local_files_only=not download)
        self.torch = torch
        self.tokenizer = transformers.AutoTokenizer.from_pretrained(MODEL, **options)
        self.model = transformers.AutoModelForMaskedLM.from_pretrained(MODEL, **options).eval()
        words = self.tokenizer.get_vocab()
        self.vocabulary = sorted(words, key=words.get)
        self.weights = [0.0] * len(self.vocabulary)
        with open(hf_hub_download(MODEL, "query_token_weights.txt", **options), encoding="utf-8") as lines:
            for line in lines:
                word, _, weight = line.rstrip("\n").rpartition("\t")
                if word:
                    self.weights[words[word]] = float(weight)
        self.special = self.tokenizer.all_special_ids

    def __call__(self, texts):
        torch = self.torch
        from .apex_medcpt import _half
        batch = self.tokenizer(texts, truncation=True, padding=True, max_length=512, return_tensors="pt",
                               return_token_type_ids=False)
        with torch.inference_mode(), _half():
            scores = self.model(**batch).logits.float()
        best = torch.relu((scores * batch["attention_mask"][..., None]).max(1).values)
        best = torch.log1p(torch.log1p(best))
        best[:, self.special] = 0
        return [dict(zip(row.nonzero()[:, 0].tolist(), row[row > 0].tolist())) for row in best]


def sense(data, encoder, *, batch=16, emit=lambda done, total: None):
    parts = list(windows(data))
    order = sorted(range(len(parts)), key=lambda k: -len(parts[k][1]))
    found = {}
    for start in range(0, len(order), batch):
        some = [parts[k] for k in order[start:start + batch]]
        for (i, _), words in zip(some, encoder([t for _, t in some])):
            held = found.setdefault(i, {})
            for word, value in words.items():
                held[word] = max(value, held.get(word, 0))
        emit(min(len(order), start + batch), len(order))
    return pack(found, encoder.vocabulary, encoder.weights)


def main():
    parser = argparse.ArgumentParser(prog="apex_sense", description=__doc__.splitlines()[0])
    parser.add_argument("book", type=Path, help="the file apex_book wrote")
    parser.add_argument("output", type=Path, help="a new .json file, outside Git")
    parser.add_argument("--download", action="store_true", help="fetch the model from huggingface.co the first time")
    args = parser.parse_args()
    try:
        data = json.loads(args.book.read_text(encoding="utf-8"))
        if data.get("format") != FORMAT:
            raise IndexProblem("This is not a book file")
        data["sense"] = sense(data, Encoder(download=args.download),
                              emit=lambda n, of: print(json.dumps({"read": n, "of": of}), flush=True) if n % 1600 == 0 else None)
        with open(args.output, "x", encoding="utf-8") as out:
            json.dump(data, out, ensure_ascii=False, separators=(",", ":"))
    except IndexProblem as error:
        sys.exit(str(error))
    except FileExistsError:
        sys.exit("The output file already exists")
    except Exception as error:  # a message could quote a private path or passage
        sys.exit(f"Could not weigh the book ({type(error).__name__})")
    print(json.dumps(dict(passages=len(data["passages"]), bytes=args.output.stat().st_size)))


if __name__ == "__main__":
    main()
