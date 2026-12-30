"""Build a separate, fully cited search index from the owner's PDF and Markdown.

Writes a new Apex ZIP that tools.apex_api can load on its own. The original archive is
only read. Encoding is slow on a CPU, so finished batches are kept and reused.
"""
import argparse
from collections import Counter
import hashlib
import json
import os
from pathlib import Path

from .apex_book import whole_sentences
from .apex_chroma import IndexProblem, write_snapshot
from .apex_corroborate import build, passages
from .apex_fill import fill
from .apex_rag import Chunk

SHARD = 512
DAMAGED = "A saved batch is damaged. Remove the batches folder and run again"


def to_chunks(found, source, prefix):
    """prefix binds an identifier to one PDF, so two editions can never share one."""
    chunks = []
    for key, meta, _, text in found:
        chapter, section, page, label, kind, table, figure = meta
        chunks.append(Chunk(f"{prefix}-{key}", source, chapter, section, page, kind, text, table, figure,
                            label, "machine_corroborated"))
    return chunks


def encode(chunks, folder, encoder, *, batch=16, emit=lambda done, total: None):
    """Encode in shards bound to their text. An interrupted run resumes at the first gap."""
    import numpy as np
    folder.mkdir(mode=0o700, exist_ok=True)
    order = sorted(range(len(chunks)), key=lambda i: len(chunks[i].text))
    vectors = None
    for start in range(0, len(order), SHARD):
        part = order[start:start + SHARD]
        pairs = [[chunks[i].heading, chunks[i].text] for i in part]
        name = hashlib.sha256(json.dumps([encoder.name, pairs]).encode()).hexdigest()[:24]
        path = folder / f"{name}.npy"
        if path.exists():
            try:
                block = np.load(path, allow_pickle=False)
            except (ValueError, EOFError):
                raise IndexProblem(DAMAGED) from None
        else:
            block = np.vstack([encoder(pairs[i:i + batch]) for i in range(0, len(pairs), batch)])
            temporary = path.with_suffix(".tmp")
            with temporary.open("wb") as stream:
                np.save(stream, block)
            os.replace(temporary, path)
        if block.shape[0] != len(part) or not np.isfinite(block).all():
            raise IndexProblem(DAMAGED)
        if vectors is None:
            vectors = np.zeros((len(chunks), block.shape[1]), dtype="float32")
        vectors[part] = block
        emit(start + len(part), len(order))
    return vectors


def write_archive(path, chunks, vectors, metadata):
    """Keep the original IDs, citation fields and dense encoder binding."""
    def records():
        for chunk, vector in zip(chunks, vectors, strict=True):
            row = {k: v for k, v in chunk.citation().items() if v is not None and k != "id"}
            if chunk.page_label is None:
                row.pop("page_label", None)
            yield chunk.id, chunk.text, row, vector

    write_snapshot(path, "apex", metadata, len(chunks), records())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", type=Path)
    parser.add_argument("markdown", type=Path)
    parser.add_argument("output", type=Path, help="Private folder that tools.apex_corroborate wrote or will write")
    parser.add_argument("--source", required=True)
    parser.add_argument("--edition", required=True)
    parser.add_argument("--name", default="apex-index.zip")
    parser.add_argument("--download", action="store_true", help="Fetch the MedCPT article encoder if missing")
    args = parser.parse_args()
    try:
        from . import apex_medcpt
        target = args.output / args.name
        if target.exists():
            raise FileExistsError
        audit, pages, annotated, _ = build(args.pdf, args.markdown, args.output, source=args.source,
                                           edition=args.edition)
        rows = json.loads((args.output / "page-map.json").read_text())["pages"]
        pages, annotated, art = fill(pages, rows, annotated)
        chunks = whole_sentences(to_chunks(passages(pages, annotated, art=art), f"{args.source}, {args.edition}",
                                           audit["binding"]["pdf_sha256"][:8]))
        vectors = encode(chunks, args.output / "batches", apex_medcpt.article_encoder(download=args.download),
                         emit=lambda done, total: print(json.dumps({"encoded": done, "of": total}), flush=True))
        write_archive(target, chunks, vectors, dict(encoder=apex_medcpt.ARTICLE, pooling="first",
                                                    pair="chapter-section", **{k: v for k, v in audit["binding"].items()
                                                                       if k.endswith("sha256")}))
        print(json.dumps(dict(passages=len(chunks), dimensions=vectors.shape[1],
                              types=Counter(c.content_type for c in chunks))))
        return 0
    except IndexProblem as exc:
        message = str(exc)
    except FileExistsError:
        message = "An index of that name exists. Choose another --name"
    except ImportError:
        message = "Install PyMuPDF and requirements-apex-dense.txt"
    except Exception:
        message = "Check local files, free space, the downloaded encoder and output permissions"
    print(json.dumps({"error": message}))
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
