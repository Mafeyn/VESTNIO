"""Bot digest: delivery times, settings buttons, message content."""

import json
from datetime import datetime, timedelta, timezone

import httpx
import respx
from pydantic import SecretStr

from vestnio import digest
from vestnio.db import repository as repo
from vestnio.db.models import Subscriber

from .conftest import requires_db
from .test_stories import _seed

UTC = timezone.utc


def _sub(**kw):
    base = dict(user_id=1, chat_id=1, digest_enabled=True, digest_hours=[9, 19], tz_offset_minutes=180, last_digest_at=None)
    return Subscriber(**{**base, **kw})


# ----------------------------------------------------------------- schedule
def test_due_slot_moscow_morning():
    now = datetime(2026, 12, 3, 6, 10, tzinfo=UTC)  # 09:10 MSK
    assert digest.due_slot(_sub(), now) == datetime(2026, 12, 3, 6, 0, tzinfo=UTC)
    # already sent for this slot
    assert digest.due_slot(_sub(last_digest_at=datetime(2026, 12, 3, 6, 5, tzinfo=UTC)), now) is None
    # sent yesterday evening → due again
    assert digest.due_slot(_sub(last_digest_at=datetime(2026, 12, 2, 16, 1, tzinfo=UTC)), now) is not None


def test_due_slot_grace_and_timezones():
    late = datetime(2026, 12, 3, 9, 30, tzinfo=UTC)  # 12:30 MSK: the 09:00 slot is 3.5 h old
    assert digest.due_slot(_sub(), late) is None
    vlad = _sub(tz_offset_minutes=600)  # UTC+10: 09:00 local = 23:00 UTC the day before
    assert digest.due_slot(vlad, datetime(2026, 12, 2, 23, 20, tzinfo=UTC)) == datetime(2026, 12, 2, 23, 0, tzinfo=UTC)
    assert digest.due_slot(_sub(digest_hours=[]), late) is None


def test_window_hours():
    now = datetime(2026, 12, 3, 16, 0, tzinfo=UTC)  # 19:00 MSK, previous slot 09:00
    assert digest._window_hours(_sub(), now) == 10
    assert digest._window_hours(_sub(digest_hours=[9]), now) == 24


def test_tz_label():
    assert digest.tz_label(180) == "МСК"
    assert digest.tz_label(-300) == "UTC−5"
    assert digest.tz_label(330) == "UTC+5:30"


# ------------------------------------------------------------------ bot flow
def _msg(text, uid=7):
    return {"message": {"text": text, "chat": {"id": uid, "type": "private"}, "from": {"id": uid, "language_code": "ru"}}}


def _cb(data, uid=7):
    return {"callback_query": {"id": "q", "data": data, "from": {"id": uid},
                               "message": {"message_id": 5, "chat": {"id": uid, "type": "private"}}}}


@requires_db
async def test_settings_buttons(sessionmaker, settings):
    bot = digest.DigestBot(settings, sessionmaker)
    assert await bot.handle(_msg("/start")) is None  # remembered, regular welcome follows
    assert await bot.handle(_msg("hello")) is None
    calls = await bot.handle(_msg("/digest"))
    assert calls[0][0] == "sendMessage" and "выключен" in calls[0][1]["text"]

    calls = await bot.handle(_cb("dg:on"))
    assert calls[0][1]["text"] == "Дайджест включён"
    assert "✅ включён" in calls[1][1]["text"] and "09:00, 19:00 (МСК)" in calls[1][1]["text"]
    await bot.handle(_cb("dg:h:21"))
    await bot.handle(_cb("dg:h:9"))
    await bot.handle(_cb("dg:c:g"))
    await bot.handle(_cb("dg:tz:+"))
    await bot.handle(_cb("dg:h:99"))  # ignored
    async with sessionmaker() as s:
        sub = await repo.get_subscriber(s, 7)
    assert sub.digest_hours == [19, 21]
    assert sub.digest_categories == ["world", "technology"]
    assert sub.tz_offset_minutes == 240
    assert sub.last_digest_at is not None  # enabling doesn't fire a missed slot

    # last topic can't be switched off
    await bot.handle(_cb("dg:c:w"))
    calls = await bot.handle(_cb("dg:c:t"))
    assert calls[0][1]["text"] == "Нужна хотя бы одна тема"
    assert await bot.handle(_cb("add:x:w")) is None  # not ours


@requires_db
async def test_send_now_and_content(sessionmaker, settings):
    await _seed(sessionmaker)
    settings.webapp_url = "https://app.example/"
    bot = digest.DigestBot(settings, sessionmaker)
    await bot.handle(_msg("/digest"))
    calls = await bot.handle(_cb("dg:now"))
    assert [c[0] for c in calls] == ["answerCallbackQuery", "sendMessage"]
    payload = calls[1][1]
    text = payload["text"]
    assert "Путин провёл переговоры" in text and "ТАСС, РБК и ещё 1" in text
    assert text.index("Пекине") < text.index("ставку")  # most-reported story first
    kb = payload["reply_markup"]["inline_keyboard"]
    assert kb[0][0]["text"] == "1" and "tgWebAppStartParam=article_" in kb[0][0]["web_app"]["url"]
    assert kb[-1][0]["web_app"]["url"] == "https://app.example/"


@requires_db
@respx.mock
async def test_send_due_digests_claims_once(sessionmaker, settings):
    await _seed(sessionmaker)
    settings.bot_token = SecretStr("123:T")
    now = datetime.now(UTC)
    local_hour = (now + timedelta(hours=3)).hour
    async with sessionmaker() as s:
        await repo.upsert_subscriber(s, user_id=1, chat_id=11, language="ru")
        await repo.upsert_subscriber(s, user_id=2, chat_id=22, language="ru")
        for uid in (1, 2):
            sub = await repo.get_subscriber(s, uid)
            sub.digest_enabled, sub.digest_hours = True, [local_hour]
        await s.commit()
    route = respx.post("https://api.telegram.org/bot123:T/sendMessage")
    route.side_effect = lambda req: httpx.Response(403 if json.loads(req.content)["chat_id"] == 22 else 200, json={})
    assert await digest.send_due_digests(settings, sessionmaker) == 1
    assert route.call_count == 2
    assert await digest.send_due_digests(settings, sessionmaker) == 0  # claimed: no repeat
    assert route.call_count == 2
    async with sessionmaker() as s:
        assert (await repo.get_subscriber(s, 2)).blocked is True
