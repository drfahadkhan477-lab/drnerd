"""One-time offline conversion of a trusted owner export in an existing legacy environment."""
import argparse
from contextlib import contextmanager
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import BadZipFile, ZipFile

from .apex_chroma import IndexProblem, write_snapshot
from .apex_recover import _rows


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
def _legacy(path, collection=None):
    """Import a trusted Chroma ZIP without fetching a default embedding model."""
    try:
        with TemporaryDirectory() as tmp:
            directory = _unpack(path, Path(tmp))
            try:
                import chromadb
                from chromadb.config import Settings
            except ImportError:
                raise IndexProblem("Use your isolated legacy environment offline or rebuild the index") from None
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


def convert(source, output, collection=None):
    if output.exists():
        raise FileExistsError
    with _legacy(source, collection) as db:
        count = db.count()
        write_snapshot(output, db.name, db.metadata, count,
                       _rows(db, ["documents", "metadatas", "embeddings"]))
        return count


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--collection")
    args = parser.parse_args()
    try:
        print(json.dumps({"rows": convert(args.source, args.output, args.collection)}))
        return 0
    except FileExistsError:
        message = "Choose a new output path"
    except IndexProblem as exc:
        message = str(exc)
    except Exception:
        message = "Cannot convert archive"
    print(json.dumps({"error": message}))
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
