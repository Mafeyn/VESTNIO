"""Stories: the same news reported by several sources, grouped into one card.

Each article gets `title_terms` — a crude, language-agnostic bag of headline word
stems (lower-cased words of 3+ letters, stop-words dropped, cut to STEM_LEN
characters so Russian inflections collapse: «санкции»/«санкций» → «санкц»).
Two headlines belong to one story when they share at least MIN_SHARED stems that
cover most of the shorter headline (see `same_story`).

A story is identified by its first article (the head): every member has
`story_id = head.id`, and the head points to itself. The feed shows heads only;
members are listed under "Also reported by" on the article screen.

Clustering runs as one serial pass after each collection (`assign_pending`), so
concurrent source polls never race to create two heads for the same story.
"""

from __future__ import annotations

import re
import unicodedata
from datetime import timedelta

STEM_LEN = 5
MIN_SHARED = 3
MIN_OVERLAP = 0.6  # shared / terms of the shorter headline
MIN_JACCARD = 0.3  # shared / union — keeps a short headline from swallowing long ones
STORY_WINDOW = timedelta(hours=36)
# smart feed: a story ranks as if published RANK_BONUS later per extra source (capped)
RANK_BONUS_MINUTES = 90
RANK_BONUS_CAP_MINUTES = 6 * 60

_WORD = re.compile(r"[^\W\d_]{3,}|\d{2,}", re.UNICODE)
_STOP = set(
    """
    это как так что чтобы для при над под без про или его ему еще ещё уже был была были было быть
    будет будут она они оно они его её ее их нас вас нам вам всех все всё весь вся этот эта эти того
    тем там тут где когда кто чем чего если только также после через перед между около более менее
    очень может могут стал стала стали свой своя свои своих новый новая новые новости заявил заявила
    заявили сообщил сообщила сообщили рассказал рассказала стало можно нужно сегодня вчера завтра
    the and for with from that this was were are has have had will would into over after about than
    its their they them his her new news says said how why what when who year years
    """.split()
)
_YEAR = re.compile(r"^(19|20)\d\d$")


def title_terms(title: str) -> str:
    """Space-separated, sorted, unique stems of a headline."""
    text = unicodedata.normalize("NFKC", title).casefold().replace("ё", "е")
    stems = set()
    for w in _WORD.findall(text):
        if w in _STOP or _YEAR.match(w):
            continue
        stems.add(w[:STEM_LEN])
    return " ".join(sorted(stems))


def same_story(a: set[str], b: set[str]) -> float:
    """Similarity score (0 = different stories)."""
    if not a or not b:
        return 0.0
    shared = len(a & b)
    if shared < MIN_SHARED:
        return 0.0
    overlap = shared / min(len(a), len(b))
    jaccard = shared / len(a | b)
    if overlap < MIN_OVERLAP or jaccard < MIN_JACCARD:
        return 0.0
    return jaccard + overlap


def best_match(terms: set[str], candidates: list[tuple[int, set[str]]]) -> int | None:
    """Story id of the most similar candidate (story_id, terms), or None."""
    best, best_score = None, 0.0
    for story_id, other in candidates:
        score = same_story(terms, other)
        if score > best_score:
            best, best_score = story_id, score
    return best


def overlap(a: set[str], b: set[str]) -> int:
    """Shared stems: a looser signal than `same_story`, used for "related" news."""
    return len(a & b)
