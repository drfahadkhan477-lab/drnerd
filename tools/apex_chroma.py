"""Load a trusted owner-local Chroma snapshot. The CLI prints aggregate counts only."""
import argparse
from collections import Counter
from contextlib import contextmanager
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import BadZipFile, ZipFile

from .apex_rag import Chunk, HybridIndex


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
                     meta.get("page_label"), meta.get("verification"))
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


def _unpack(path, destination):
    # Chroma can migrate its database on open. Only open a disposable copy.
    with ZipFile(path) as archive:
        seen, databases = set(), []
        remaining = 2 * 1024**3
        for item in archive.infolist():
            name = Path(item.filename)
            remaining -= item.file_size
            if (name.is_absolute() or ".." in name.parts or "\\" in item.filename
                    or ":" in item.filename or name in seen or remaining < 0):
                raise IndexProblem("Unsafe or oversized archive")
            seen.add(name)
            if name.name == "chroma.sqlite3" and not item.is_dir():
                databases.append(destination / name.parent)
        if len(databases) != 1:
            raise IndexProblem("Expected one database in archive")
        archive.extractall(destination)
    return databases[0]


@contextmanager
def open_snapshot(path, collection=None):
    """Import a trusted Chroma ZIP without fetching a default embedding model."""
    try:
        with TemporaryDirectory() as tmp:
            directory = _unpack(path, Path(tmp))
            try:
                import chromadb
                from chromadb.config import Settings
            except ImportError:
                raise IndexProblem("Install chromadb in the local environment") from None
            client = chromadb.PersistentClient(
                path=str(directory), settings=Settings(anonymized_telemetry=False))
            try:
                if collection is None:
                    names = client.list_collections()
                    if len(names) != 1:
                        raise IndexProblem("Select one collection with --collection")
                    collection = names[0].name
                snapshot = client.get_collection(collection, embedding_function=None)
                yield snapshot
            finally:
                client.close()
    except IndexProblem:
        raise
    except (BadZipFile, OSError):
        raise IndexProblem("Cannot read archive or temporary database") from None
    except Exception:
        # Third-party exceptions can include paths, identifiers and document text.
        raise IndexProblem("Cannot open collection") from None


def load_archive(path, collection=None, *, schema_only=False):
    with open_snapshot(path, collection) as snapshot:
        return inspect_schema(snapshot) if schema_only else load_collection(snapshot)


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
