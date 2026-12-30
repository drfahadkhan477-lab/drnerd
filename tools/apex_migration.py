"""Check a converted index against the old database it came from, without ChromaDB.

The old export is read directly: SQLite for the passages and their metadata, the vector file and the
write-ahead rows for the embeddings. So the converter and its library do not mark their own work.
Prints counts only. Nothing is written, and neither archive is changed.
"""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import pickle
import sqlite3
import struct
from tempfile import TemporaryDirectory
from zipfile import BadZipFile, ZipFile

import numpy as np

from .apex_chroma import IndexProblem, _citation_fields, load_archive, open_snapshot
from .apex_convert import _unpack

IDENTIFIERS = ("table_id", "figure_id", "page_label", "verification", "source", "chapter", "section", "page",
               "content_type")


class _Envelope:
    """Stands for the old library's PersistentData, whose fields are the same dictionary. It runs nothing."""


class _Plain(pickle.Unpickler):
    """Numbers, texts and dictionaries only. A pickle that names any other class or function is refused."""

    def find_class(self, module, name):
        if (module, name) == ("chromadb.segment.impl.vector.local_persistent_hnsw", "PersistentData"):
            return _Envelope
        raise IndexProblem("The old vector map holds more than plain data")


def _file_vectors(folder, dimension):
    """Vectors by id from the old nearest-neighbour file, whose records are links, vector, then label."""
    maps = folder / "index_metadata.pickle"
    if not maps.exists():
        return {}
    with maps.open("rb") as stream:
        held = _Plain(stream).load()
    labels = (vars(held) if isinstance(held, _Envelope) else held)["id_to_label"]
    head = (folder / "header.bin").read_bytes()
    _, start, _, count, size, label_at, vector_at = struct.unpack_from("<i6Q", head)
    data = np.fromfile(folder / "data_level0.bin", dtype=np.uint8)
    if (start or label_at - vector_at != dimension * 4 or size != label_at + 8 or data.size < count * size):
        raise IndexProblem("The old vector file has another layout")
    records = data[:count * size].reshape(count, size)
    vectors = records[:, vector_at:label_at].copy().view("<f4")
    place = {int(l): i for i, l in enumerate(records[:, label_at:].copy().view("<u8")[:, 0])}
    return {key: vectors[place[label]] for key, label in labels.items() if label in place}


def read_old(folder, collection=None):
    """Return (name, metadata, {id: (document, metadata, vector)}, repeated ids) from one old collection."""
    database = sqlite3.connect((folder / "chroma.sqlite3").resolve().as_uri() + "?mode=ro", uri=True)
    try:
        found = [r for r in database.execute("select id, name, dimension from collections")
                 if collection in (None, r[1])]
        if len(found) != 1:
            raise IndexProblem("Select one collection with --collection")
        key, name, dimension = found[0]
        value = "coalesce(string_value, int_value, float_value, bool_value)"
        about = dict(database.execute("select key, coalesce(str_value, int_value, float_value, bool_value) "
                                      "from collection_metadata where collection_id = ?", (key,)))
        segments = {scope: s for s, scope in database.execute(
            "select id, scope from segments where collection = ?", (key,))}
        rows, repeated, fields = {}, 0, {}
        for number, name_, held in database.execute(
                f"select m.id, m.key, {value} from embedding_metadata m join embeddings e on e.id = m.id "
                "where e.segment_id = ?", (segments["METADATA"],)):
            fields.setdefault(number, {})[name_] = held
        vectors = _file_vectors(folder / segments["VECTOR"], dimension) if (folder / segments["VECTOR"]).is_dir() else {}
        # A row that was never folded into the vector file still waits in the queue. The later one counts.
        for id_, blob in database.execute("select id, vector from embeddings_queue where vector is not null and topic "
                                          "like ? order by seq_id", ("%/" + key,)):
            vectors[id_] = np.frombuffer(blob, dtype="<f4")
        for number, id_ in database.execute("select id, embedding_id from embeddings where segment_id = ?",
                                            (segments["METADATA"],)):
            meta = fields.get(number, {})
            repeated += id_ in rows
            rows[id_] = (meta.pop("chroma:document", None), meta, vectors.get(id_))
        return name, about, rows, repeated
    finally:
        database.close()


def compare(old, new):
    """Count every difference between {id: (document, metadata, vector)} and the same from the new archive."""
    counts, distance, cosine = Counter(), 0.0, 1.0
    changed = Counter()
    for key, (text, meta, vector) in old.items():
        if key not in new:
            continue
        other_text, other, other_vector = new[key]
        counts["documents_changed"] += text != other_text
        counts["metadata_changed"] += meta != (other or {})
        for name in IDENTIFIERS:
            changed[name] += meta.get(name) != (other or {}).get(name)
        if vector is None:
            counts["old_vector_missing"] += 1
        elif len(vector) != len(other_vector):
            counts["dimension_changed"] += 1
        else:
            same = vector.tobytes() == np.asarray(other_vector, dtype="<f4").tobytes()
            counts["vectors_identical"] += same
            if not same:
                a, b = np.asarray(vector, dtype=float), np.asarray(other_vector, dtype=float)
                distance = max(distance, float(np.abs(a - b).max()))
                cosine = min(cosine, float(a @ b / (np.linalg.norm(a) * np.linalg.norm(b) or 1)))
    return dict(old_rows=len(old), new_rows=len(new), missing=len(old.keys() - new.keys()),
                added=len(new.keys() - old.keys()),
                **{k: counts[k] for k in ("documents_changed", "metadata_changed", "old_vector_missing",
                                          "dimension_changed", "vectors_identical")},
                fields_changed={k: v for k, v in changed.items() if v},
                largest_vector_difference=distance, lowest_cosine=round(cosine, 9))


def page_check(rows, page_map):
    """Whether each row's page exists in the page map, in the chapter that the row names."""
    held = {}
    for page in page_map["pages"]:
        if page["printed_page"] and page["verification_status"] == "machine_corroborated":
            held.setdefault(page["printed_page"], set()).add(f"{page['chapter_number']}. {page['chapter_title']}")
    counts = Counter(rows_checked=0, page_unknown=0, chapter_differs=0)
    for _, meta, _ in rows.values():
        counts["rows_checked"] += 1
        chapters = held.get(str(meta.get("page_label") or meta.get("page")))
        counts["page_unknown"] += chapters is None
        counts["chapter_differs"] += chapters is not None and meta.get("chapter") not in chapters
    return dict(counts)


def quality(rows):
    """Faults that a faithful copy would carry along."""
    documents = Counter(text for text, _, _ in rows.values())
    vectors = [v for _, _, v in rows.values() if v is not None]
    issues = Counter()
    for _, meta, _ in rows.values():
        issues.update(_citation_fields(meta)[1].keys())
    names = lambda key: len({m[key] for _, m, _ in rows.values() if m.get(key)})
    return dict(
        types=Counter(m.get("content_type") for _, m, _ in rows.values()),
        verification=Counter(m.get("verification") or "not_stated" for _, m, _ in rows.values()),
        citation_fields_missing=issues, repeated_documents=sum(n - 1 for n in documents.values()),
        electronic_page_rows=sum(bool(m.get("page_label")) for _, m, _ in rows.values()),
        table_names=names("table_id"), figure_names=names("figure_id"),
        dimensions=sorted({len(v) for v in vectors}),
        invalid_vectors=sum(not np.isfinite(v).all() or not v.any() for v in vectors),
        unit_length_vectors=sum(abs(float(np.linalg.norm(v)) - 1) < 1e-3 for v in vectors))


def encoder_check(rows, encode, *, sample=64):
    """Encode some passages again. High cosines show that the named encoder and its preparation are the right ones."""
    from .apex_rag import Chunk
    keys = sorted(rows, key=lambda k: hashlib.sha256(k.encode()).digest())[:sample]
    values = []
    for key in keys:
        text, meta, vector = rows[key]
        heading = Chunk(key, meta["source"], meta["chapter"], meta["section"], int(meta["page"]), "text", text).heading
        again = encode([[heading, text]])[0]
        values.append(float(again @ vector / np.linalg.norm(vector)))
    return dict(passages=len(values), lowest_cosine=round(min(values), 4),
                median_cosine=round(float(np.median(values)), 4))


def refusals(path):
    """Damage copies of the new archive. The reader must refuse each one."""
    with ZipFile(path) as archive:
        parts = {name: archive.read(name) for name in archive.namelist()}

    def flipped(name, at):
        data = bytearray(parts[name])
        data[at] ^= 1
        return {**parts, name: bytes(data)}

    half = len(parts["vectors.f32"]) // 8 * 4
    lines = parts["rows.jsonl"].splitlines(keepends=True)
    damaged = {
        "changed_vector": flipped("vectors.f32", half),
        "changed_passage": {**parts, "rows.jsonl": parts["rows.jsonl"].replace(b"e", b"a", 1)},
        "missing_row": {**parts, "rows.jsonl": b"".join(lines[:-1])},
        "rows_in_another_order": {**parts, "rows.jsonl": b"".join([lines[-1], *lines[:-1]])},
        "missing_vectors": {k: v for k, v in parts.items() if k != "vectors.f32"},
        "extra_member": {**parts, "extra.bin": b"x"},
    }
    if len(lines) < 2:
        del damaged["rows_in_another_order"]
    result = {}
    with TemporaryDirectory() as folder:
        copy = Path(folder) / "damaged.zip"
        for name, members in damaged.items():
            with ZipFile(copy, "w") as archive:
                for member, data in members.items():
                    archive.writestr(member, data)
            result[name] = _refused(copy)
        copy.write_bytes(path.read_bytes()[:-1000])
        result["cut_short"] = _refused(copy)
    return result


def _refused(path):
    try:
        load_archive(path)
    except IndexProblem:
        return "refused"
    return "ACCEPTED"


def check(old, new, *, collection=None, page_map=None, encode=None):
    with TemporaryDirectory() as folder:
        name, about, before, repeated = read_old(_unpack(old, Path(folder)), collection)
    with open_snapshot(new) as snapshot:
        got = snapshot.get(limit=snapshot.count(), offset=0, include=["documents", "metadatas", "embeddings"])
        after = {k: row for k, *row in zip(got["ids"], got["documents"], got["metadatas"], got["embeddings"])}
        kept = snapshot.metadata == about
    report = dict(comparison=dict(compare(before, after), repeated_old_ids=repeated, index_metadata_kept=kept),
                  encoder=dict(name=about.get("encoder"), pooling=about.get("pooling"), pair=about.get("pair")),
                  quality=quality(after), damaged_copies=refusals(new))
    if page_map:
        report["pages"] = page_check(after, page_map)
    if encode:
        report["encoded_again"] = encoder_check(after, encode)
    c = report["comparison"]
    report["identical"] = (kept and not repeated and c["vectors_identical"] == c["old_rows"] == c["new_rows"]
                           and not any(c[k] for k in ("missing", "added", "documents_changed", "metadata_changed")))
    report["passed"] = report["identical"] and set(report["damaged_copies"].values()) == {"refused"}
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("old", type=Path, help="The original Chroma ZIP")
    parser.add_argument("new", type=Path, help="The Apex ZIP made from it")
    parser.add_argument("--collection")
    parser.add_argument("--page-map", type=Path, help="page-map.json from tools.apex_corroborate")
    parser.add_argument("--encode", action="store_true",
                        help="Also encode 64 passages again with the downloaded MedCPT article encoder")
    args = parser.parse_args()
    try:
        encode = None
        if args.encode:
            from .apex_medcpt import article_encoder
            encode = article_encoder()
        report = check(args.old, args.new, collection=args.collection, encode=encode,
                       page_map=json.loads(args.page_map.read_text()) if args.page_map else None)
        print(json.dumps(report, indent=1))
        return 0 if report["passed"] else 1
    except IndexProblem as exc:
        message = str(exc)
    except (BadZipFile, OSError, sqlite3.Error, KeyError, struct.error, pickle.UnpicklingError):
        message = "Cannot read one of the archives"
    except Exception:
        message = "Cannot compare the archives"
    print(json.dumps({"error": message}))
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
