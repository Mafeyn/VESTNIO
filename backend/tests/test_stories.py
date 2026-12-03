"""Stories: grouping the same news from several sources, "top now", reader prefs."""

from datetime import datetime, timedelta, timezone

import httpx
import pytest

from vestnio import stories
from vestnio.api.app import create_app
from vestnio.db import repository as repo
from vestnio.domain import RawItem, SourceConfig
from vestnio.normalizer import normalize

from .conftest import requires_db

NOW = datetime.now(timezone.utc).replace(microsecond=0)


def _terms(title):
    return set(stories.title_terms(title).split())


# ------------------------------------------------------------------ matching
def test_title_terms_collapse_inflections_and_drop_noise():
    t = _terms("Путин провёл переговоры с Си Цзиньпином в Пекине в 2026 году")
    assert {"путин", "прове", "перег", "цзинь", "пекин"} <= t
    assert "2026" not in t and "си" not in t


@pytest.mark.parametrize(
    "a,b",
    [
        ("Путин провёл переговоры с Си Цзиньпином в Пекине", "Си Цзиньпин и Путин провели переговоры в Пекине"),
        ("Valve анонсировала Half-Life 3 для Steam Deck", "Half-Life 3 официально анонсирована: Valve выпустит игру на Steam Deck"),
        ("ЦБ сохранил ключевую ставку на уровне 16%", "Банк России сохранил ключевую ставку 16% — ЦБ"),
    ],
)
def test_same_story(a, b):
    assert stories.same_story(_terms(a), _terms(b)) > 0


@pytest.mark.parametrize(
    "a,b",
    [
        ("Путин провёл переговоры с Си Цзиньпином в Пекине", "Путин провёл совещание по экономике"),
        ("Вышел трейлер GTA 6", "Вышел трейлер новой части Assassin's Creed"),
        ("Apple представила iPhone 18", "Samsung представила Galaxy S27"),
    ],
)
def test_different_stories(a, b):
    assert stories.same_story(_terms(a), _terms(b)) == 0


def test_best_match_picks_closest():
    t = _terms("ЦБ сохранил ключевую ставку на уровне 16%")
    cands = [(1, _terms("ЦБ повысил ставку")), (2, _terms("Банк России сохранил ключевую ставку 16%"))]
    assert stories.best_match(t, cands) == 2
    assert stories.best_match(_terms("Вышел трейлер GTA 6"), cands) is None


def test_mute_tsquery():
    assert repo.build_mute_tsquery(["политика", "чемпионат мира", " "]) == "(политика:*) | (чемпионат:* & мира:*)"
    assert repo.build_mute_tsquery([]) is None


# ------------------------------------------------------------------ database
SOURCES = [
    SourceConfig(id="tass", name="ТАСС", url="https://tass.example/rss", category="world", method="rss"),
    SourceConfig(id="rbc", name="РБК", url="https://rbc.example/rss", category="world", method="rss"),
    SourceConfig(id="tg-news", name="Канал", url="https://t.me/s/news", category="world", method="telegram"),
    SourceConfig(id="dtf", name="DTF", url="https://dtf.example/rss", category="gaming", method="rss"),
]

ITEMS = [  # (source, title, hours ago)
    ("tass", "Путин провёл переговоры с Си Цзиньпином в Пекине", 5),
    ("rbc", "Си Цзиньпин и Путин провели переговоры в Пекине", 4),
    ("tg-news", "Путин и Си Цзиньпин провели переговоры в Пекине — главное", 3),
    ("tass", "ЦБ сохранил ключевую ставку на уровне 16%", 2),
    ("rbc", "Банк России сохранил ключевую ставку 16%", 1),
    ("dtf", "Вышел трейлер GTA 6", 1),
    ("tass", "В Москве выпал первый снег", 6),
]


async def _seed(sessionmaker):
    by_id = {s.id: s for s in SOURCES}
    async with sessionmaker() as s:
        await repo.sync_sources(s, SOURCES, 15)
        for i, (sid, title, ago) in enumerate(ITEMS):
            item = RawItem(
                title=title,
                url=f"https://{sid}.example/{i}",
                external_id=f"{sid}-{i}",
                summary="Кратко",
                published=NOW - timedelta(hours=ago),
            )
            await repo.insert_articles(s, [normalize(item, by_id[sid])])
        joined = await repo.assign_pending_stories(s)
    return joined


@requires_db
async def test_assign_and_collapse(sessionmaker):
    assert await _seed(sessionmaker) == 3  # rbc+tg join the summit story, rbc joins the rate story
    async with sessionmaker() as s:
        rows, _ = await repo.query_articles(s, repo.ArticleQuery(limit=50))
        titles = [a.title for a, _ in rows]
        assert len(rows) == 4  # 7 articles, 2 stories collapsed to their first report
        assert "Путин провёл переговоры с Си Цзиньпином в Пекине" in titles
        assert "Банк России сохранил ключевую ставку 16%" not in titles
        # no collapse when a source is picked or when searching
        rows, _ = await repo.query_articles(s, repo.ArticleQuery(source_ids=["rbc"], limit=50))
        assert len(rows) == 2
        rows, _ = await repo.query_articles(s, repo.ArticleQuery(q="ставку", limit=50))
        assert len(rows) == 2
        # second pass is a no-op
        assert await repo.assign_pending_stories(s) == 0


@requires_db
async def test_top_and_prefs(sessionmaker):
    await _seed(sessionmaker)
    async with sessionmaker() as s:
        top = await repo.top_stories(s, hours=12)
        assert [a.title for a, _ in top] == [
            "Путин провёл переговоры с Си Цзиньпином в Пекине",  # 3 sources
            "ЦБ сохранил ключевую ставку на уровне 16%",  # 2 sources
        ]
        assert await repo.top_stories(s, hours=12, categories=["gaming"]) == []
        muted = await repo.top_stories(s, hours=12, mute=["ставк"])
        assert len(muted) == 1
        rows, _ = await repo.query_articles(s, repo.ArticleQuery(mute=["путин", "трейлер"], limit=50))
        assert {a.title for a, _ in rows} == {"ЦБ сохранил ключевую ставку на уровне 16%", "В Москве выпал первый снег"}
        rows, _ = await repo.query_articles(s, repo.ArticleQuery(exclude_source_ids=["tass"], limit=50))
        assert {a.source_id for a, _ in rows} == {"dtf"}  # tass reported both stories first


@requires_db
async def test_api_story_fields(sessionmaker, settings):
    await _seed(sessionmaker)
    app = create_app(settings)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as c:
        feed = (await c.get("/api/v1/articles?limit=50")).json()["data"]
        summit = next(a for a in feed if "Пекине" in a["title"])
        assert summit["story"]["size"] == 3
        assert summit["story"]["sources"] == ["ТАСС", "РБК", "Канал"]
        assert next(a for a in feed if "снег" in a["title"])["story"] is None

        top = (await c.get("/api/v1/top?hours=12")).json()["data"]
        assert top[0]["id"] == summit["id"]
        assert len((await c.get("/api/v1/top?hours=12&mute=Пекин")).json()["data"]) == 1

        members = (await c.get(f"/api/v1/stories/{summit['story']['id']}")).json()["data"]
        assert [m["source"]["name"] for m in members] == ["ТАСС", "РБК", "Канал"]
        tg = members[2]
        assert (await c.get("/api/v1/stories/999999")).status_code == 404

        detail = (await c.get(f"/api/v1/articles/{tg['id']}")).json()["data"]
        assert detail["story"]["id"] == summit["id"]
        assert (await c.get("/api/v1/articles?mute=" + "&mute=".join(["x"] * 31))).status_code == 422


# --------------------------------------------------------- smart feed, recs
@requires_db
async def test_smart_sort_lifts_big_stories(sessionmaker):
    await _seed(sessionmaker)
    async with sessionmaker() as s:
        smart, cursor = await repo.query_articles(s, repo.ArticleQuery(sort="smart", limit=2))
        # both multi-source stories outrank the 1-hour-old single GTA post:
        # rate story 1 h ago + 90 min bonus, summit 3 h ago + 2 × 90 min
        assert [a.title for a, _ in smart] == [
            "ЦБ сохранил ключевую ставку на уровне 16%",
            "Путин провёл переговоры с Си Цзиньпином в Пекине",
        ]
        assert smart[0][0].rank_at > smart[0][0].published_at
        rest, _ = await repo.query_articles(s, repo.ArticleQuery(sort="smart", cursor=cursor, limit=10))
        ids = [a.id for a, _ in smart + rest]
        assert len(ids) == len(set(ids)) == 4  # cursor pages don't overlap
        assert rest[0][0].title == "Вышел трейлер GTA 6"


@requires_db
async def test_related_and_for_you(sessionmaker, settings):
    await _seed(sessionmaker)
    extra = SourceConfig(id="ria", name="РИА", url="https://ria.example/rss", category="world", method="rss")
    async with sessionmaker() as s:
        await repo.sync_sources(s, SOURCES + [extra], 15)
        for i, title in enumerate(["Путин обсудит с Си Цзиньпином торговлю", "Курс рубля к юаню вырос"]):
            item = RawItem(title=title, url=f"https://ria.example/{i}", external_id=f"ria-{i}", published=NOW - timedelta(minutes=30))
            await repo.insert_articles(s, [normalize(item, extra)])
        await repo.assign_pending_stories(s)
        rows, _ = await repo.query_articles(s, repo.ArticleQuery(limit=50))
        by_title = {a.title: a for a, _ in rows}
        summit = by_title["Путин провёл переговоры с Си Цзиньпином в Пекине"]

        related = await repo.related_articles(s, summit.id)
        assert [a.title for a, _ in related] == ["Путин обсудит с Си Цзиньпином торговлю"]

        recs = await repo.for_you(s, [summit.id])
        titles = [a.title for a, _ in recs]
        assert titles[0] == "Путин обсудит с Си Цзиньпином торговлю"  # same words, category, fresh
        assert summit.title not in titles  # already read
        assert titles[-1] == "Вышел трейлер GTA 6"  # other category ranks last
        assert await repo.for_you(s, []) == []

    app = create_app(settings)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as c:
        r = await c.get(f"/api/v1/foryou?read={summit.id}")
        assert r.status_code == 200 and r.json()["data"][0]["title"] == "Путин обсудит с Си Цзиньпином торговлю"
        assert (await c.get("/api/v1/foryou?read=1,x")).status_code == 422
        rel = (await c.get(f"/api/v1/articles/{summit.id}/related")).json()["data"]
        assert len(rel) == 1
        feed = (await c.get("/api/v1/articles?sort=smart&limit=2")).json()
        assert feed["meta"]["sort"] == "smart" and feed["data"][0]["rank_at"]
