"""MedCPT encoders and reranker, run on this machine from files already downloaded.

MedCPT is a pair. Passages go through the article encoder as (title, text) and
questions through the query encoder, both read at the first token. Swapping the two,
or averaging the tokens, gives vectors of the same size that do not belong together.
"""
import os

import numpy as np

os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")

ARTICLE = "ncbi/MedCPT-Article-Encoder"
QUERY = "ncbi/MedCPT-Query-Encoder"
CROSS = "ncbi/MedCPT-Cross-Encoder"
SECOND = "cross-encoder/ms-marco-MiniLM-L12-v2"        # small and general. Its order is fused with MedCPT's
DIMENSIONS = 768


def _load(name, head, download):
    import transformers
    transformers.logging.set_verbosity_error()
    options = dict(local_files_only=not download)
    return (transformers.AutoTokenizer.from_pretrained(name, **options),
            getattr(transformers, head).from_pretrained(name, **options).eval())


def _half():
    """Half precision where the processor has instructions for it, plain floats elsewhere."""
    import torch
    fast = bool(getattr(torch.cpu, "_is_avx512_bf16_supported", lambda: False)())
    return torch.autocast("cpu", dtype=torch.bfloat16, enabled=fast)


def _units(vectors):
    return vectors / np.linalg.norm(vectors, axis=1, keepdims=True)


class Encoder:
    def __init__(self, name, length, *, download=False):
        self.name, self.length = name, length
        self.tokenizer, self.model = _load(name, "AutoModel", download)

    def __call__(self, texts, *, pooling="first"):
        import torch
        batch = self.tokenizer(texts, truncation=True, padding=True, max_length=self.length,
                               return_tensors="pt")
        with torch.inference_mode(), _half():
            states = self.model(**batch).last_hidden_state
            if pooling == "mean":
                mask = batch["attention_mask"][..., None]
                states = (states * mask).sum(1) / mask.sum(1)
            else:
                states = states[:, 0]
        return _units(states.float().numpy())


def article_encoder(**options):
    return Encoder(ARTICLE, 512, **options)


def query_encoder(**options):
    encoder = Encoder(QUERY, 64, **options)
    return lambda question: encoder([question])[0]


def reranker(name=CROSS, *, keep=20, length=384, **options):
    """Score the best fused candidates only. The rest stay below them in their old order.

    name is any downloaded cross-encoder with one score for each pair. Their scales differ, so a lowest score that was
    chosen for one of them means nothing for another.
    """
    tokenizer, model = _load(name, "AutoModelForSequenceClassification", options.get("download", False))

    def score(question, chunks):
        import torch
        head = chunks[:keep]
        # Passages of like length together: a batch is as slow as its longest one.
        order = sorted(range(len(head)), key=lambda i: len(head[i].text))
        scores = [0.0] * len(head)
        for at in range(0, len(order), 8):
            some = order[at:at + 8]
            batch = tokenizer([[question, f"{head[i].heading}. {head[i].text}"] for i in some], truncation=True,
                              padding=True, max_length=length, return_tensors="pt")
            with torch.inference_mode(), _half():
                found = model(**batch).logits.float().reshape(-1).tolist()
            for i, value in zip(some, found, strict=True):
                scores[i] = value
        floor = min(scores)
        return scores + [floor - 1 - i for i in range(len(chunks) - len(head))]

    return score


def main():
    import argparse
    parser = argparse.ArgumentParser(description="Download the MedCPT question encoder and reranker once. "
                                                 "Afterwards the server reads them from this computer.")
    parser.add_argument("--reranker", default=CROSS, help="Fetch another cross-encoder in place of MedCPT's")
    parser.add_argument("--second", nargs="?", const=SECOND, help=f"Also fetch a second one, {SECOND} unless named")
    args = parser.parse_args()
    try:
        query_encoder(download=True)
        for name in filter(None, (args.reranker, args.second)):
            reranker(name, download=True)
    except Exception:
        print("The models could not be fetched. Check the connection, free space and requirements-apex-dense.txt")
        return 1
    print("The question encoder and the reranker are on this computer")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
