"""Build a separate, fully cited search index from the owner's PDF and Markdown.

Writes a new Chroma ZIP that tools.apex_api can load on its own. The original archive is
only read. Encoding is slow on a CPU, so finished batches are kept and reused.
"""
import argparse
from collections import Counter
import hashlib
import json
import os
from pathlib import Path
import re
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile

from .apex_chroma import IndexProblem
from .apex_corroborate import build, passages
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


def heading(chunk):
    """The passage's title for the encoder. A section called "Treatment" says nothing without its chapter."""
    return f"{re.sub(r'^[0-9]+[.] *', '', chunk.chapter)}: {chunk.section}"


def encode(chunks, folder, encoder, *, batch=16, emit=lambda done, total: None):
    """Encode in shards bound to their text. An interrupted run resumes at the first gap."""
    import numpy as np
    folder.mkdir(mode=0o700, exist_ok=True)
    order = sorted(range(len(chunks)), key=lambda i: len(chunks[i].text))
    vectors = None
    for start in range(0, len(order), SHARD):
        part = order[start:start + SHARD]
        pairs = [[heading(chunks[i]), chunks[i].text] for i in part]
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
    """Write a new Chroma ZIP beside the inputs. Never replaces a file."""
    import chromadb
    from chromadb.config import Settings
    with TemporaryDirectory() as folder:
        db = chromadb.PersistentClient(path=folder, settings=Settings(anonymized_telemetry=False))
        try:
            store = db.create_collection("apex", embedding_function=None, metadata=metadata)
            for start in range(0, len(chunks), 1000):
                part = chunks[start:start + 1000]
                fields = [{k: v for k, v in c.citation().items() if v is not None and k != "id"} for c in part]
                for chunk, row in zip(part, fields):
                    if chunk.page_label is None:
                        row.pop("page_label")
                store.add(ids=[c.id for c in part], documents=[c.text for c in part], metadatas=fields,
                          embeddings=vectors[start:start + 1000])
            if store.count() != len(chunks):
                raise IndexProblem("The new collection is incomplete")
        finally:
            db.close()
        partial = path.with_suffix(".partial")
        with ZipFile(partial, "w", compression=ZIP_DEFLATED) as archive:
            for item in sorted(Path(folder).rglob("*")):
                if item.is_file():
                    archive.write(item, item.relative_to(folder))
        try:
            os.link(partial, path)               # fails if the name is taken
        finally:
            partial.unlink()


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
        chunks = to_chunks(passages(pages, annotated), f"{args.source}, {args.edition}",
                           audit["binding"]["pdf_sha256"][:8])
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
        message = "Install PyMuPDF, chromadb and requirements-apex-dense.txt"
    except Exception:
        message = "Check local files, free space, the downloaded encoder and output permissions"
    print(json.dumps({"error": message}))
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
