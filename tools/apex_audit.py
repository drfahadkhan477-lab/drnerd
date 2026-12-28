"""Cross-check a private review folder. Report only aggregate counts."""
import argparse
from bisect import bisect_right
from collections import Counter
import hashlib
import json
from pathlib import Path

from .apex_chroma import IndexProblem, open_snapshot
from .apex_pages import _pages, blank_ranges, propose
from .apex_rag import MAX_CONTEXT_CHARS
from .apex_recover import markdown_index, read_annotations, recover
from .apex_review import read_candidates


def coverage(groups, spans):
    """Reconstruct each group from its contained ranges, excluding all boundary crossings."""
    starts = [g[0] for g in groups]
    ends = [0] * len(groups)
    counts = [0] * len(groups)
    outside = partial = 0
    for first, last in spans:
        i = bisect_right(starts, first) - 1
        if i < 0 or last > groups[i][1]:
            outside += 1
            if ((i >= 0 and first <= groups[i][1]) or
                    (i + 1 < len(groups) and last >= starts[i + 1])):
                partial += 1
            continue
        if (not counts[i] and first != starts[i]) or (counts[i] and first > ends[i]):
            raise IndexProblem("Group contains a gap or missing start")
        ends[i] = max(ends[i], last)
        counts[i] += 1
    if any(counts[i] != g[4] or ends[i] != g[1] for i, g in enumerate(groups)):
        raise IndexProblem("Range counts or boundaries do not match the worksheet")
    return {"outside_groups": outside, "partially_overlapping": partial}


def corroboration(groups, ranges):
    """How the machine's rows cover each worksheet group. A whole group may still await its owner."""
    starts = [r[0] for r in ranges]
    counts = Counter()
    for first, last, *_, hint, _ in groups:
        inside = bisect_right(starts, first) - 1
        if inside >= 0 and last <= ranges[inside][1]:
            counts["whole"] += 1
            counts["hint_differs"] += hint is not None and str(hint) != str(
                ranges[inside][2]["page_label"] or ranges[inside][2]["page"])
        elif (inside >= 0 and first <= ranges[inside][1]) or (
                inside + 1 < len(ranges) and starts[inside + 1] <= last):
            counts["needs_split"] += 1
        else:
            counts["no_corroborated_line"] += 1
    return dict(counts)


def audit(folder, *, corroborated=None, ranges=None, markdown=None, archive=None, collection=None, pdf=None):
    if (archive or pdf) and not markdown:
        raise IndexProblem("Archive and PDF checks require Markdown")
    if collection and not archive:
        raise IndexProblem("Collection selection requires an archive")
    text = markdown.read_text(encoding="utf-8-sig") if markdown else None
    if text is None:
        digest, spans = blank_ranges(folder / "review.csv")
    else:
        digest = hashlib.sha256(text.encode()).hexdigest()
        _, spans = blank_ranges(folder / "review.csv", digest=digest, size=text.count("\n") + 1)
    groups = read_candidates(folder / "candidates.csv", spans)
    report = dict(groups=len(groups), candidate_ranges=sum(g[4] for g in groups),
                  pdf_positions=len({g[2] for g in groups}),
                  groups_without_hint=sum(g[3] is None for g in groups))
    if ranges:
        _, original = blank_ranges(ranges, digest=digest)
        report.update(coverage(groups, original), original_ranges=len(original))
    if corroborated:
        machine = read_annotations(corroborated, digest, "machine_corroborated")
        report["machine_corroborated"] = corroboration(groups, machine)
    verified = folder / "verified.csv"
    reviewed = read_annotations(verified, digest) if verified.exists() else []
    lookup = {g[:2]: g for g in groups}
    positions, expected = {}, []
    disagreements = 0
    for first, last, meta in reviewed:
        if (first, last) not in lookup:
            raise IndexProblem("Verified range is not an original worksheet group")
        _, _, pos, hint, count = lookup[first, last]
        if positions.setdefault(pos, meta["page"]) != meta["page"]:
            raise IndexProblem("Conflicting printed pages for one PDF position")
        disagreements += hint is not None and meta["page"] != hint
        expected.append(count)
    report.update(confirmed_groups=len(reviewed), confirmed_ranges=sum(expected),
                  label_disagreements=disagreements)
    if not reviewed:
        return dict(report, status="pending_review")
    if text is None:
        return dict(report, status="metadata_only")
    if pdf:
        bounds = [(a, b) for a, b, _ in reviewed]
        matches, _ = propose(text, bounds, _pages(pdf))
        if [g[:3] for g in matches] != [lookup[pair][:3] for pair in bounds]:
            raise IndexProblem("Confirmed ranges do not match unique PDF text at expected positions")
        report["pdf_text_matches"] = len(matches)
    if archive:
        with open_snapshot(archive, collection) as snapshot:
            index, _ = recover(snapshot, text, reviewed, expected_counts=expected)
    else:
        index = markdown_index(text, reviewed)
    if index is None or not index.chunks:
        raise IndexProblem("No usable chunks")
    if any(len(chunk.text) > MAX_CONTEXT_CHARS for chunk in index.chunks):
        raise IndexProblem("An indexed passage exceeds the prompt budget")
    return dict(report, status="index_loaded", chunks=len(index.chunks),
                dimensions=index.dimensions, types=dict(Counter(c.content_type for c in index.chunks)))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, help="Folder with candidates.csv, review.csv and optional verified.csv")
    parser.add_argument("--ranges", type=Path, help="Original ungrouped blank range CSV")
    parser.add_argument("--corroborated", type=Path, help="machine-corroborated.csv from tools.apex_corroborate")
    parser.add_argument("--markdown", type=Path, help="Original Markdown for testing the confirmed index")
    parser.add_argument("--pdf", type=Path, help="Recheck confirmed groups against the local PDF text layer")
    parser.add_argument("--archive", type=Path, help="Check a trusted Chroma ZIP instead of Markdown-only indexing")
    parser.add_argument("--collection")
    args = parser.parse_args()
    try:
        report = audit(**vars(args))
        print(json.dumps(report))
        return 0 if report["status"] == "index_loaded" else 2
    except IndexProblem as error:
        message = str(error)
    except ImportError:
        message = "Install the required local packages"
    except Exception:
        message = "Check local file types, permissions and encoding"
    print(json.dumps({"status": "error", "error": message}))
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
