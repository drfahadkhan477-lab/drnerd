"""Load a trusted owner-local Apex snapshot. The CLI prints aggregate counts only."""
import argparse
from collections import Counter
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile

import numpy as np

from .apex_rag import Chunk, HybridIndex, page_fields


class IndexProblem(ValueError):
    """Only fixed messages and known field names may reach the CLI."""

    def __init__(self, message, fields=None):
        super().__init__(message)
        self.fields = fields or {}


_REQUIRED = ("source", "chapter", "section", "page", "content_type")
# Only these fixed names may be reported. They are leads, never substitutions.
_HINTS = {name.replace("_", ""): name for name in (
    "chapter_number", "chapter_title", "chapter_id", "ch", "section_title",
    "section_id", "heading", "subheading", "header_1", "header_2", "header_3",
    "page_number", "page_no", "page_num", "page_label", "page_index", "page_start",
    "page_end", "start_page", "end_page", "pdf_page", "printed_page", "pages",
    "type", "kind", "category", "chunk_type", "element_type", "figure_id",
    "table_id", "start_index", "end_index", "offset", "chunk_id", "chunk_index",
    "metadata", "verification", "file_name", "file_path", "title", "url",
)}
_HINTS.update({name.replace("_", ""): name + "_variant" for name in _REQUIRED})


def _page_end(meta):
    """The later printed page that a passage ends on, or None.

    An older index can use this name for a number, an empty text, its own page again or a page of the PDF. None of them
    may keep the passage out or reach a citation. A sentence that a page end cut goes on at most three pages later.
    """
    try:
        page, label = page_fields(meta["page_end"])
        first = page_fields(meta.get("page_label") or meta["page"])
        near = 0 <= page - first[0] <= 3
    except (KeyError, TypeError, ValueError):
        return None
    return (label or str(page)) if near and (page, label) != first else None


def _citation_fields(metadata):
    """Share the exact same normalization and checks between inspection and import."""
    meta = dict(metadata or {})
    if type(meta.get("chapter")) is int and meta["chapter"] > 0:
        meta["chapter"] = str(meta["chapter"])
    page = meta.get("page")
    if isinstance(page, str) and page.isascii() and page.isdecimal() and len(page) <= 9:
        meta["page"] = int(page)
    if meta.get("page_label") == str(meta.get("page")):
        meta["page_label"] = None                # the plain number again, not an electronic page
    if "page_end" in meta:
        meta["page_end"] = _page_end(meta)
    issues = {}
    for key in _REQUIRED:
        value = meta.get(key)
        if key not in meta:
            issues[key] = "missing"
        elif value is None:
            issues[key] = "null"
        elif isinstance(value, str) and not value.strip():
            issues[key] = "blank"
        elif key == "page":
            if type(value) is not int:
                issues[key] = "invalid_format" if isinstance(value, str) else "wrong_type"
            elif value <= 0:
                issues[key] = "nonpositive"
        elif not isinstance(value, str):
            issues[key] = "wrong_type"
        elif key == "content_type" and value not in ("text", "table", "figure"):
            issues[key] = "unsupported"
    return meta, issues


def _batches(collection, batch_size, fields):
    count = collection.count()
    if count < 1 or batch_size < 1:
        raise IndexProblem("Empty collection or invalid batch size")
    for offset in range(0, count, batch_size):
        size = min(batch_size, count - offset)
        batch = collection.get(limit=size, offset=offset, include=fields)
        if any(batch.get(key) is None or len(batch[key]) != size for key in fields):
            raise IndexProblem("Incomplete collection batch")
        yield batch, size


def inspect_schema(collection, *, batch_size=256):
    """Count citation field states without requesting documents or embeddings."""
    fields = {key: Counter() for key in _REQUIRED}
    hints = Counter()
    total = ready = unknown = 0
    for batch, size in _batches(collection, batch_size, ["metadatas"]):
        total += size
        for metadata in batch["metadatas"]:
            meta, issues = _citation_fields(metadata)
            ready += not issues
            for name, counts in fields.items():
                counts[issues.get(name, "valid")] += 1
            names = {_HINTS.get(key.lower().replace("_", "").replace("-", "").replace(" ", ""))
                     for key in meta if key not in _REQUIRED}
            unknown += None in names
            hints.update(names - {None})
    return {"rows": total, "rows_with_required_fields": ready, "fields": fields,
            "other_known_fields": hints, "rows_with_unrecognized_fields": unknown}


def _chunk(key, document, metadata, problems):
    meta, issues = _citation_fields(metadata)
    bad = list(issues)
    for name, value in (("id", key), ("document", document)):
        if not isinstance(value, str) or not value.strip():
            bad.append(name)
    if bad:
        problems.update(bad)
        return None
    try:
        return Chunk(key, meta["source"], meta["chapter"], meta["section"], meta["page"],
                     meta["content_type"], document, meta.get("table_id"), meta.get("figure_id"),
                     meta.get("page_label"), meta.get("verification"), meta.get("page_end"))
    except ValueError:
        problems["invalid_label"] += 1
        return None


def load_collection(collection, *, batch_size=256):
    """Read one stable snapshot. Never silently drop records or infer source locations."""
    chunks, vectors = [], []
    problems = Counter()
    fields = ["documents", "metadatas", "embeddings"]
    for batch, size in _batches(collection, batch_size, fields):
        if batch.get("ids") is None or len(batch["ids"]) != size:
            raise IndexProblem("Incomplete collection batch")
        for key, document, metadata, vector in zip(batch["ids"], *(batch[k] for k in fields)):
            chunk = _chunk(key, document, metadata, problems)
            if chunk is not None:
                chunks.append(chunk)
                vectors.append(vector)
    if problems:
        raise IndexProblem("Invalid citation or document fields", problems)
    try:
        return HybridIndex(chunks, vectors=vectors, encoder=(getattr(collection, "metadata", None) or {}).get("encoder"))
    except (ValueError, TypeError, OverflowError):
        raise IndexProblem("Duplicate IDs or invalid embeddings") from None


_LIMIT = 2 * 1024**3
_MEMBERS = {"manifest.json", "rows.jsonl", "vectors.f32"}


def write_snapshot(path, name, metadata, count, rows):
    """Publish a complete private ZIP without overwriting a previous export."""
    if path.exists():
        raise FileExistsError
    with TemporaryDirectory(dir=path.parent) as temp:
        target = Path(temp) / "index.zip"
        vectors = Path(temp) / "vectors.f32"
        seen = set()
        dimension = None
        row_hash, vector_hash = hashlib.sha256(), hashlib.sha256()
        with ZipFile(target, "x", compression=ZIP_DEFLATED) as archive:
            with archive.open("rows.jsonl", "w") as records, vectors.open("xb") as data:
                for key, document, fields, vector in rows:
                    values = np.asarray(vector, dtype="<f4")
                    if (not isinstance(key, str) or not key.strip() or key in seen
                            or not isinstance(document, str) or not document.strip()
                            or not isinstance(fields, (dict, type(None)))
                            or values.ndim != 1 or values.size == 0 or not np.isfinite(values).all()
                            or not values.any() or dimension not in (None, values.size)):
                        raise IndexProblem("Invalid index row or vector")
                    seen.add(key)
                    dimension = values.size
                    line = (json.dumps([key, document, fields], allow_nan=False) + "\n").encode()
                    raw = values.tobytes()
                    row_hash.update(line)
                    vector_hash.update(raw)
                    records.write(line)
                    data.write(raw)
            if not seen or len(seen) != count:
                raise IndexProblem("Incomplete collection")
            archive.write(vectors, "vectors.f32")
            manifest = dict(format="apex-index-v1", name=name, metadata=metadata or {},
                            rows=count, dimensions=dimension, rows_sha256=row_hash.hexdigest(),
                            vectors_sha256=vector_hash.hexdigest())
            header = json.dumps(manifest, allow_nan=False).encode()
            if len(header) > 1024**2:
                raise IndexProblem("Oversized index metadata")
            archive.writestr("manifest.json", header)
            if sum(item.file_size for item in archive.infolist()) > _LIMIT:
                raise IndexProblem("Oversized index")
        target.chmod(0o600)
        os.link(target, path)


class _Snapshot:
    """Read data only. No extraction, object deserialization or model loading."""

    def __init__(self, archive, collection):
        items = archive.infolist()
        if any(Path(item.filename).name == "chroma.sqlite3" for item in items):
            raise IndexProblem("Legacy Chroma archive. Run convert on a trusted local copy first")
        if (len(items) != len(_MEMBERS) or set(archive.namelist()) != _MEMBERS
                or sum(item.file_size for item in items) > _LIMIT
                or archive.getinfo("manifest.json").file_size > 1024**2):
            raise IndexProblem("Invalid or oversized Apex archive")
        info = json.loads(archive.read("manifest.json"))
        count, dim = info["rows"], info["dimensions"]
        if (info["format"] != "apex-index-v1" or not isinstance(info["metadata"], dict)
                or not isinstance(info["name"], str) or not info["name"]
                or type(count) is not int or count <= 0 or type(dim) is not int or dim <= 0
                or archive.getinfo("vectors.f32").file_size != count * dim * 4
                or collection not in (None, info["name"])):
            raise IndexProblem("Cannot open collection")
        self.metadata = info["metadata"]
        self.rows = []
        seen = set()
        row_hash = hashlib.sha256()
        with archive.open("rows.jsonl") as records:
            for line in records:
                row_hash.update(line)
                row = json.loads(line)
                if not isinstance(row, list) or len(row) != 3:
                    raise IndexProblem("Invalid index row")
                key, document, fields = row
                if (not isinstance(key, str) or not key.strip() or key in seen
                        or not isinstance(document, str) or not document.strip()
                        or not isinstance(fields, (dict, type(None))) or len(seen) >= count):
                    raise IndexProblem("Invalid index row")
                seen.add(key)
                self.rows.append(row)
        if len(self.rows) != count or row_hash.hexdigest() != info["rows_sha256"]:
            raise IndexProblem("Incomplete collection")
        self.archive = archive
        self.vector_digest = info["vectors_sha256"]
        self.vectors = None

    def count(self):
        return len(self.rows)

    def get(self, *, limit, offset, include):
        rows = self.rows[offset:offset + limit]
        batch = {"ids": [r[0] for r in rows]}
        for i, key in enumerate(("documents", "metadatas"), 1):
            if key in include:
                batch[key] = [r[i] for r in rows]
        if "embeddings" in include:
            if self.vectors is None:
                raw = self.archive.read("vectors.f32")
                if hashlib.sha256(raw).hexdigest() != self.vector_digest:
                    raise IndexProblem("Mismatched index vectors")
                values = np.frombuffer(raw, dtype="<f4")
                self.vectors = values.reshape(self.count(), -1)
                if not np.isfinite(self.vectors).all() or not self.vectors.any(axis=1).all():
                    raise IndexProblem("Invalid embeddings")
            batch["embeddings"] = self.vectors[offset:offset + limit]
        return batch


@contextmanager
def open_snapshot(path, collection=None):
    try:
        with ZipFile(path) as archive:
            yield _Snapshot(archive, collection)
    except IndexProblem:
        raise
    except Exception:
        raise IndexProblem("Cannot open collection") from None


def load_archive(path, collection=None, *, schema_only=False):
    with open_snapshot(path, collection) as snapshot:
        if schema_only:
            return inspect_schema(snapshot)
        index = load_collection(snapshot)
        index.pdf_sha256 = snapshot.metadata.get("pdf_sha256")
        return index


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--collection")
    parser.add_argument("--schema", action="store_true", help="Report metadata coverage only")
    args = parser.parse_args()
    try:
        if args.schema:
            print(json.dumps(load_archive(args.archive, args.collection, schema_only=True)))
            return 0
        index = load_archive(args.archive, args.collection)
    except IndexProblem as problem:
        report = {"error": str(problem)}
        if problem.fields:
            report["invalid_rows_by_field"] = problem.fields
        print(json.dumps(report))
        return 1
    print(json.dumps({"chunks": len(index.chunks), "dimensions": index.dimensions,
                      "types": Counter(c.content_type for c in index.chunks)}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
