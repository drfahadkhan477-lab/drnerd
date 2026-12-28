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

    def __post_init__(self):
        for value in (self.id, self.source, self.chapter, self.section, self.text):
            if not isinstance(value, str) or not value.strip():
                raise ValueError("Missing chunk text or citation field")
        if type(self.page) is not int or self.page < 1:
            raise ValueError("Expected a positive page number")
        if self.page_label is not None and not re.fullmatch(
                rf"{self.page}\.e[1-9][0-9]{{0,2}}", self.page_label):
            raise ValueError("Page label does not belong to the page")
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
        return {
            "id": self.id, "source": self.source, "chapter": self.chapter,
            "section": self.section, "page": self.page, "content_type": self.content_type,
            "table_id": self.table_id, "figure_id": self.figure_id,
            "page_label": self.page_label or str(self.page), "verification": self.verification,
        }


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
                 encoder: str | None = None):
        """encoder names the model the vectors came from. Equal sizes prove nothing."""
        self.encoder = encoder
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

        self._postings = defaultdict(list)
        self._lengths = []
        for i, chunk in enumerate(self.chunks):
            # A heading often holds the subject that the passage under it only calls "it".
            place = (chunk.chapter, chunk.section, chunk.table_id or chunk.figure_id or "")
            terms = plain_words(" ".join((*place, chunk.text)))
            self._lengths.append(len(terms))
            for term, frequency in Counter(terms).items():
                self._postings[term].append((i, frequency))
        self._average = sum(self._lengths) / max(count, 1)

    @property
    def dimensions(self):
        return 0 if self._vectors is None else self._vectors.shape[1]

    def _bm25(self, terms):
        scores = Counter()
        k1, b = 1.2, 0.75
        for term in dict.fromkeys(terms):
            postings = self._postings.get(term, ())
            df = len(postings)
            idf = log1p((len(self.chunks) - df + 0.5) / (df + 0.5))
            for i, frequency in postings:
                penalty = k1 * (1 - b + b * self._lengths[i] / self._average)
                scores[i] += idf * frequency * (k1 + 1) / (frequency + penalty)
        return scores

    def _distinct(self, order):
        """Keep the better placed of two passages that are nearly the same words."""
        kept, seen = [], []
        for i in order:
            chunk = self.chunks[i]
            terms = Counter(plain_words(chunk.text))
            if not any(kind == chunk.content_type and
                       (terms & other).total() >= 0.9 * max(terms.total(), other.total())
                       for kind, other in seen):
                kept.append(i)
                seen.append((chunk.content_type, terms))
        return kept

    def search(self, query: str, *, vector: Vector | None = None, limit: int = 5,
               min_similarity: float = 0.0, rerank: Reranker | None = None, pool: int = 50,
               keep: Callable[[Chunk], bool] | None = None,
               min_score: float | None = None) -> list[Chunk]:
        """Fuse each channel's best results, drop copies, then rerank.

        pool is the number taken from each channel. keep filters on citation fields.
        min_score is a reranker score below which a passage is not evidence.
        """
        if type(pool) is not int or pool < 1:
            raise ValueError("Invalid candidate pool")
        if type(limit) is not int or limit < 1 or not 0 <= min_similarity <= 1:
            raise ValueError("Invalid result limit or similarity threshold")
        pool = max(pool, limit)
        terms = plain_words(query)
        if not terms or not self.chunks:
            return []
        allowed = None if keep is None else [bool(keep(c)) for c in self.chunks]
        channels = [self._bm25(terms)]
        if allowed:
            channels[0] = {i: s for i, s in channels[0].items() if allowed[i]}
        if vector is not None:
            unit = _unit(vector)
            if self._vectors is None or len(unit) != self.dimensions:
                raise ValueError("Query vector does not match index")
            similarity = self._vectors @ unit
            # Only the best candidates of this channel can be fused, so rank those alone.
            if allowed:
                similarity = np.where(allowed, similarity, -1.0)
            top = np.argsort(-similarity, kind="stable")[:pool]
            channels.append({int(i): float(similarity[i]) for i in top
                             if similarity[i] > 0 and similarity[i] >= min_similarity})

        # Reciprocal rank fusion avoids treating BM25 and cosine as comparable.
        # Break ties in input order, including at the candidate boundary.
        fused = Counter()
        for scores in channels:
            ranked = sorted(scores, key=lambda i: (-scores[i], i))
            for rank, i in enumerate(ranked[:pool], start=1):
                fused[i] += 1 / (60 + rank)
        order = sorted(fused, key=lambda i: (-fused[i], i))
        order = self._distinct(order)
        if rerank and order:
            candidates = tuple(self.chunks[i] for i in order)
            scores = tuple(rerank(query, candidates))
            if len(scores) != len(order) or not all(map(isfinite, scores)):
                raise ValueError("Expected one finite reranker score per candidate")
            scored = dict(zip(order, scores))
            order = sorted(order, key=scored.get, reverse=True)
            if min_score is not None:
                order = [i for i in order if scored[i] >= min_score]
        return [self.chunks[i] for i in order[:limit]]
