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


def reranker(*, keep=20, length=384, **options):
    """Score the best fused candidates only. The rest stay below them in their old order."""
    tokenizer, model = _load(CROSS, "AutoModelForSequenceClassification", options.get("download", False))

    def score(question, chunks):
        import torch
        head = chunks[:keep]
        batch = tokenizer([[question, f"{c.heading}. {c.text}"] for c in head], truncation=True,
                          padding=True, max_length=length, return_tensors="pt")
        with torch.inference_mode(), _half():
            scores = model(**batch).logits.float().reshape(-1).tolist()
        floor = min(scores)
        return scores + [floor - 1 - i for i in range(len(chunks) - len(head))]

    return score


def main():
    import argparse
    argparse.ArgumentParser(description="Download the MedCPT question encoder and reranker once. "
                                        "Afterwards the server reads them from this computer.").parse_args()
    try:
        query_encoder(download=True)
        reranker(download=True)
    except Exception:
        print("The models could not be fetched. Check the connection, free space and requirements-apex-dense.txt")
        return 1
    print("MedCPT question encoder and reranker are on this computer")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
