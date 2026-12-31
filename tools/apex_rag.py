"""In-memory reference retrieval. No file access, network or model dependency."""
from __future__ import annotations

from collections import Counter, defaultdict
from dataclasses import dataclass, field
from math import isfinite, log1p
import re
from typing import Callable, Iterable, Sequence

import numpy as np


MAX_CONTEXT_CHARS = 12000


@dataclass(frozen=True)
class Chunk:
    """One page-local passage, table or figure caption with its source location."""

    id: str
    source: str
    chapter: str
    section: str
    page: int
    content_type: str
    text: str = field(repr=False)
    table_id: str | None = None
    figure_id: str | None = None
    page_label: str | None = None    # an electronic page such as 530.e3, which follows page 530
    verification: str | None = None  # owner_confirmed, machine_corroborated or not stated
    page_end: str | None = None      # where its last sentence ends, if that is on a later page

    def __post_init__(self):
        for value in (self.id, self.source, self.chapter, self.section, self.text):
            if not isinstance(value, str) or not value.strip():
                raise ValueError("Missing chunk text or citation field")
        if type(self.page) is not int or self.page < 1:
            raise ValueError("Expected a positive page number")
        if self.page_label is not None and not re.fullmatch(
                rf"{self.page}\.e[1-9][0-9]{{0,2}}", self.page_label):
            raise ValueError("Page label does not belong to the page")
        if self.page_end is not None and page_fields(self.page_end)[0] < self.page:
            raise ValueError("A passage cannot end before it begins")
        if self.verification not in (None, "owner_confirmed", "machine_corroborated"):
            raise ValueError("Unknown verification state")
        if self.content_type not in ("text", "table", "figure"):
            raise ValueError("Unknown content type")
        for kind, label in (("table", self.table_id), ("figure", self.figure_id)):
            if label is not None and (
                self.content_type != kind or not isinstance(label, str) or not label.strip()
            ):
                raise ValueError("Invalid table or figure identifier")

    @property
    def heading(self):
        """A section called "Treatment" says nothing to a model without its chapter."""
        return f"{re.sub('^[0-9]+[.] *', '', self.chapter)}: {self.section}"

    def citation(self):
        place = {
            "id": self.id, "source": self.source, "chapter": self.chapter,
            "section": self.section, "page": self.page, "content_type": self.content_type,
            "table_id": self.table_id, "figure_id": self.figure_id,
            "page_label": self.page_label or str(self.page), "verification": self.verification,
        }
        if self.page_end:
            place["page_end"] = self.page_end
        return place


def page_fields(value):
    """Read 530 or the electronic page 530.e3 as a page number and its label."""
    match = re.fullmatch(r"([1-9][0-9]{0,8})(\.e[1-9][0-9]{0,2})?", str(value).strip())
    if not match:
        raise ValueError("Expected a printed page")
    return int(match[1]), match[0] if match[2] else None


Vector = Sequence[float]
Reranker = Callable[[str, Sequence[Chunk]], Iterable[float]]


def _unit(vector: Vector):
    vector = np.asarray(vector, dtype=np.float64)
    norm = np.linalg.norm(vector) if vector.ndim == 1 else 0
    if not norm or not isfinite(norm):
        raise ValueError("Expected a finite nonzero vector")
    return (vector / norm).astype(np.float32)


_GREEK = {c: f" {name} " for c, name in zip("αβγδκλμµωπθτψφρη", (
    "alpha beta gamma delta kappa lambda mu mu omega pi theta tau psi phi rho eta").split())}
_GREEK.update(dict.fromkeys("⁰¹²³⁴⁵⁶⁷⁸⁹ᵃᵇᶜᵈᵉᶠᵍ", " "))        # a raised figure is no part of its word
_GREEK = str.maketrans(_GREEK)


def plain_words(text):
    """The words of a text. A Greek letter is its name, so a question that says beta finds β."""
    # A soft hyphen marks a word that was only divided to fit its line.
    return re.findall(r"\w+", re.sub("\xad\\s*", "", text).casefold().translate(_GREEK))


class HybridIndex:
    """BM25 and optional exact cosine search over aligned document vectors."""

    def __init__(self, chunks: Iterable[Chunk], *, vectors: Iterable[Vector] | None = None,
                 encoder: str | None = None, words: Callable[[str], list[str]] = plain_words,
                 heading_weight: int = 1):
        """encoder names the model the vectors came from. Equal sizes prove nothing.

        words makes the terms that BM25 counts, of passages and questions alike (tools/apex_terms.py has a medical one).
        """
        self.encoder, self._words = encoder, words
        self.chunks = tuple(chunks)
        count = len(self.chunks)
        if len({c.id for c in self.chunks}) != count:
            raise ValueError("Duplicate chunk ID")
        self._vectors = None
        if vectors is not None:
            units = [_unit(v) for v in vectors]
            if len(units) != count or len(set(map(len, units))) > 1:
                raise ValueError("Expected one same-sized vector per chunk")
            self._vectors = np.stack(units) if units else None

        postings, lengths = defaultdict(list), []
        for i, chunk in enumerate(self.chunks):
            # A heading often holds the subject that the passage under it only calls "it".
            place = words(" ".join((chunk.chapter, chunk.section, chunk.table_id or chunk.figure_id or "")))
            terms = place * heading_weight + words(chunk.text)
            lengths.append(len(terms))
            for term, frequency in Counter(terms).items():
                postings[term].append((i, frequency))
        lengths = np.array(lengths, dtype=float)
        k1, b = 1.2, 0.75
        penalty = k1 * (1 - b + b * lengths / max(lengths.mean() if count else 1, 1e-9))
        self._weights = {}
        for term, held in postings.items():
            at, frequency = np.array(held).T
            idf = log1p((count - len(held) + 0.5) / (len(held) + 0.5))
            self._weights[term] = at, idf * frequency * (k1 + 1) / (frequency + penalty[at])

    def reworded(self, words, *, heading_weight=1):
        """The same passages and vectors, with BM25 counting other terms."""
        index = HybridIndex(self.chunks, encoder=self.encoder, words=words, heading_weight=heading_weight)
        index._vectors = self._vectors
        return index

    @property
    def dimensions(self):
        return 0 if self._vectors is None else self._vectors.shape[1]

    def _bm25(self, query, also=()):
        """also holds further (words, weight) to look for beside the question's own."""
        scores = np.zeros(len(self.chunks))
        for text, weight in ((query, 1.0), *also):
            for term in dict.fromkeys(self._words(text)):
                if term in self._weights:
                    at, values = self._weights[term]
                    scores[at] += weight * values
        return scores

    def _distinct(self, order):
        """Keep the better placed of two passages that print the same text under the same heading.

        Only a copy is dropped. Passages one word, figure or sign apart can say the opposite: "should" and "should not", 5 mg
        and 50 mg, < and \u2265. Both must be found, or the model that answers never sees that they disagree.
        """
        kept, seen = [], set()
        for i in order:
            chunk = self.chunks[i]
            # Table layout can bind a unit to a row or heading. Keep even cosmetic
            # layout variants when unsure. Only rejoin line-wrapped prose and captions.
            text = chunk.text
            if chunk.content_type != "table":
                text = " ".join(re.sub("\xad\\s*", "", chunk.text).split())
            printed = chunk.content_type, chunk.chapter, chunk.section, chunk.table_id, chunk.figure_id, text
            if printed not in seen:
                kept.append(i)
                seen.add(printed)
        return kept

    def search(self, query: str, *, vector: Vector | None = None, limit: int = 5,
               min_similarity: float = 0.0, rerank: Reranker | None = None, pool: int = 50,
               keep: Callable[[Chunk], bool] | None = None, min_score: float | None = None,
               also: Sequence[tuple[str, float]] = (), lexical: bool = True,
               second: Reranker | None = None) -> list[Chunk]:
        """Fuse each channel's best results, drop copies, then rerank.

        pool is the number taken from each channel. keep filters on citation fields.
        min_score is a reranker score below which a passage is not evidence.
        also widens BM25 with further (words, weight). The reranker still gets the question alone.
        second is another reranker: the order is then fused from both, and min_score still reads the first one's scores.
        lexical=False searches by vector only, to measure that channel.
        """
        if type(pool) is not int or pool < 1:
            raise ValueError("Invalid candidate pool")
        if type(limit) is not int or limit < 1 or not 0 <= min_similarity <= 1:
            raise ValueError("Invalid result limit or similarity threshold")
        if second and not rerank:
            raise ValueError("A second reranker needs a first")
        pool = max(pool, limit)
        if not plain_words(query) or not self.chunks:
            return []
        allowed = None if keep is None else np.array([bool(keep(c)) for c in self.chunks])
        channels = []

        def add(scores, least):
            # Only the best candidates of a channel can be fused. Ties stay in input order.
            if allowed is not None:
                scores = np.where(allowed, scores, -1.0)
            top = np.argsort(-scores, kind="stable")[:pool]
            channels.append([int(i) for i in top if scores[i] > 0 and scores[i] >= least])

        if lexical:
            add(self._bm25(query, also), 0)
        if vector is not None:
            unit = _unit(vector)
            if self._vectors is None or len(unit) != self.dimensions:
                raise ValueError("Query vector does not match index")
            add(self._vectors @ unit, min_similarity)

        # Reciprocal rank fusion avoids treating BM25 and cosine as comparable.
        # Break ties in input order, including at the candidate boundary.
        fused = Counter()
        for ranked in channels:
            for rank, i in enumerate(ranked, start=1):
                fused[i] += 1 / (60 + rank)
        order = sorted(fused, key=lambda i: (-fused[i], i))
        order = self._distinct(order)
        if rerank and order:
            candidates = tuple(self.chunks[i] for i in order)

            def judged(reranker):
                scores = tuple(reranker(query, candidates))
                if len(scores) != len(order) or not all(map(isfinite, scores)):
                    raise ValueError("Expected one finite reranker score per candidate")
                return dict(zip(order, scores))

            scored = judged(rerank)
            ranked = sorted(order, key=scored.get, reverse=True)
            if second:
                other = sorted(order, key=judged(second).get, reverse=True)
                points = Counter()
                for reading in (ranked, other):
                    for rank, i in enumerate(reading, start=1):
                        points[i] += 1 / (20 + rank)
                ranked.sort(key=points.get, reverse=True)
            order = ranked
            if min_score is not None:
                order = [i for i in order if scored[i] >= min_score]
        return [self.chunks[i] for i in order[:limit]]
