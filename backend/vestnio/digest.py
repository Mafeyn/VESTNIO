"""Bot digest: the main stories of the last hours, sent at the times a user picks.

  /digest → settings with buttons: on/off, delivery hours, topics, time zone, "send now"

Content: stories reported by the most sources since the previous delivery
(repository.top_stories), topped up with the newest stories when the news is quiet.
Delivery: `send_due_digests` is called by the collector (GitHub Actions `cli digest`,
the APScheduler worker, the API's self-refresh). Each slot is claimed with an atomic
UPDATE, so overlapping runs never send the same digest twice.
"""

from __future__ import annotations

import html
import logging
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from .bot_replies import lang_for, webapp_url
from .config import Settings
from .db import repository as repo
from .db.models import Subscriber

log = logging.getLogger("vestnio.digest")

Call = tuple[str, dict[str, Any]]

HOUR_CHOICES = (7, 8, 9, 12, 15, 18, 19, 21)
CATEGORIES = {"world": "🌍 Мир", "technology": "💻 Технологии", "gaming": "🎮 Игры"}
_CAT_CODE = {"w": "world", "t": "technology", "g": "gaming"}
GRACE = timedelta(hours=3)  # a late cron run still delivers within this window
ITEMS = 7
MONTHS = "января февраля марта апреля мая июня июля августа сентября октября ноября декабря".split()


def _tz(sub: Subscriber) -> timezone:
    return timezone(timedelta(minutes=sub.tz_offset_minutes))


def tz_label(minutes: int) -> str:
    sign = "+" if minutes >= 0 else "−"
    h, m = divmod(abs(minutes), 60)
    base = f"UTC{sign}{h}" + (f":{m:02d}" if m else "")
    return "МСК" if minutes == 180 else base


def due_slot(sub: Subscriber, now: datetime) -> datetime | None:
    """The most recent delivery time (UTC) that is due and not yet sent, if any."""
    local = now.astimezone(_tz(sub))
    best = None
    for h in sub.digest_hours or []:
        slot = local.replace(hour=int(h), minute=0, second=0, microsecond=0)
        if slot > local:
            slot -= timedelta(days=1)
        slot_utc = slot.astimezone(timezone.utc)
        if now - slot_utc >= GRACE:
            continue
        if sub.last_digest_at is not None and sub.last_digest_at >= slot_utc:
            continue
        if best is None or slot_utc > best:
            best = slot_utc
    return best


def _window_hours(sub: Subscriber, now: datetime) -> int:
    """Hours since the previous delivery: 12 for 9:00/21:00, 24 for once a day."""
    hours = sorted(int(h) for h in (sub.digest_hours or []))
    if len(hours) < 2:
        return 24
    local_h = now.astimezone(_tz(sub)).hour
    prev = [h for h in hours if h < local_h]
    gap = (local_h - prev[-1]) if prev else (local_h + 24 - hours[-1])
    return max(6, min(24, gap))


# ------------------------------------------------------------------ content
async def build_digest(
    session: AsyncSession, sub: Subscriber, settings: Settings, now: datetime | None = None
) -> dict[str, Any] | None:
    """sendMessage payload with the digest, or None when there is nothing to send."""
    now = now or datetime.now(timezone.utc)
    cats = [c for c in (sub.digest_categories or []) if c in CATEGORIES] or list(CATEGORIES)
    hours = _window_hours(sub, now)
    rows = await repo.top_stories(session, hours=hours, categories=cats, limit=ITEMS)
    if len(rows) < ITEMS:
        seen = {a.id for a, _ in rows}
        extra = await repo.latest_heads(session, hours=hours, categories=cats, limit=ITEMS * 2)
        rows += [r for r in extra if r[0].id not in seen][: ITEMS - len(rows)]
    if not rows:
        return None
    info = await repo.story_info(session, [a.story_id for a, _ in rows if a.story_id])

    local = now.astimezone(_tz(sub))
    title = "☀️ Утренний дайджест" if local.hour < 12 else "🌤 Дневной дайджест" if local.hour < 17 else "🌙 Вечерний дайджест"
    lines = [f"<b>{title}</b> · {local.day} {MONTHS[local.month - 1]}", ""]
    buttons = []
    base = settings.webapp_url or ""
    for i, (a, s) in enumerate(rows, 1):
        story = info.get(a.story_id or 0)
        if story and len(story.sources) > 1:
            names = story.sources[:2]
            more = len(story.sources) - len(names)
            who = ", ".join(names) + (f" и ещё {more}" if more else "")
        else:
            who = s.name
        lines.append(f"{i}. <a href=\"{html.escape(a.url, quote=True)}\">{html.escape(a.title)}</a>")
        lines.append(f"    <i>{html.escape(who)}</i>")
        if base:
            buttons.append({"text": str(i), "web_app": {"url": webapp_url(base, f"article_{a.id}")}})
    lines += ["", "Номер под сообщением открывает новость в VESTNIO. Настройки: /digest"]
    payload: dict[str, Any] = {
        "chat_id": sub.chat_id,
        "text": "\n".join(lines),
        "parse_mode": "HTML",
        "disable_web_page_preview": True,
    }
    if base:
        rows_kb = [buttons[i : i + 4] for i in range(0, len(buttons), 4)]
        rows_kb.append([{"text": "Открыть VESTNIO", "web_app": {"url": base}}])
        payload["reply_markup"] = {"inline_keyboard": rows_kb}
    return payload


async def send_due_digests(settings: Settings, sessionmaker: async_sessionmaker[AsyncSession]) -> int:
    """Send every digest that is due now. Returns how many were sent."""
    if not settings.bot_token:
        return 0
    now = datetime.now(timezone.utc)
    api = f"https://api.telegram.org/bot{settings.bot_token.get_secret_value()}"
    sent = 0
    async with sessionmaker() as s:
        subs = await repo.digest_subscribers(s)
    due = [(sub, slot) for sub in subs if (slot := due_slot(sub, now)) is not None]
    if not due:
        return 0
    async with httpx.AsyncClient(timeout=15) as client:
        for sub, slot in due:
            async with sessionmaker() as s:
                if not await repo.claim_digest(s, sub.user_id, slot):
                    continue  # another run got there first
                payload = await build_digest(s, sub, settings, now)
            if payload is None:
                continue
            try:
                r = await client.post(f"{api}/sendMessage", json=payload)
            except httpx.HTTPError as exc:
                log.warning("digest to %s failed: %s", sub.user_id, exc)
                continue
            if r.status_code == 403:  # the user blocked the bot
                async with sessionmaker() as s:
                    row = await repo.get_subscriber(s, sub.user_id)
                    if row:
                        row.blocked = True
                        await s.commit()
            elif r.status_code != 200:
                log.warning("digest to %s: telegram %s %s", sub.user_id, r.status_code, r.text[:200])
            else:
                sent += 1
    if sent:
        log.info("digests sent: %d", sent)
    return sent


# ------------------------------------------------------------- bot settings
def _send(chat_id: int, text: str, markup: dict | None = None) -> Call:
    payload: dict[str, Any] = {"chat_id": chat_id, "text": text, "parse_mode": "HTML"}
    if markup:
        payload["reply_markup"] = markup
    return ("sendMessage", payload)


def settings_view(sub: Subscriber) -> tuple[str, dict]:
    hours = sorted(int(h) for h in (sub.digest_hours or []))
    cats = [c for c in CATEGORIES if c in (sub.digest_categories or [])]
    status = "✅ включён" if sub.digest_enabled and hours else "⏸ выключен"
    when = ", ".join(f"{h:02d}:00" for h in hours) or "не выбрано"
    text = (
        "📬 <b>Дайджест VESTNIO</b>\n"
        "Главные новости приходят сюда в выбранное время. Первыми идут сюжеты, о которых пишет больше всего источников.\n\n"
        f"Статус: {status}\n"
        f"Время: {when} ({tz_label(sub.tz_offset_minutes)})\n"
        f"Темы: {', '.join(CATEGORIES[c] for c in cats)}"
    )
    mark = lambda on: "✓ " if on else ""  # noqa: E731
    kb = [
        [{"text": "⏸ Выключить" if sub.digest_enabled else "▶️ Включить", "callback_data": "dg:on"}],
        [{"text": f"{mark(h in hours)}{h:02d}:00", "callback_data": f"dg:h:{h}"} for h in HOUR_CHOICES[:4]],
        [{"text": f"{mark(h in hours)}{h:02d}:00", "callback_data": f"dg:h:{h}"} for h in HOUR_CHOICES[4:]],
        [{"text": f"{mark(c in cats)}{label}", "callback_data": f"dg:c:{c[0]}"} for c, label in CATEGORIES.items()],
        [
            {"text": "◀ −1 ч", "callback_data": "dg:tz:-"},
            {"text": tz_label(sub.tz_offset_minutes), "callback_data": "dg:noop"},
            {"text": "+1 ч ▶", "callback_data": "dg:tz:+"},
        ],
        [{"text": "📨 Прислать сейчас", "callback_data": "dg:now"}],
    ]
    return text, {"inline_keyboard": kb}


class DigestBot:
    """/digest command and its buttons; also remembers everyone who presses /start."""

    def __init__(self, settings: Settings, sessionmaker: async_sessionmaker[AsyncSession]):
        self.settings = settings
        self.sessionmaker = sessionmaker

    async def handle(self, update: dict[str, Any]) -> list[Call] | None:
        if "callback_query" in update:
            return await self._on_callback(update["callback_query"])
        message = update.get("message") or {}
        chat = message.get("chat") or {}
        user = message.get("from") or {}
        if chat.get("type") != "private" or not user.get("id"):
            return None
        text = (message.get("text") or "").strip()
        command = text.split(" ")[0].split("@")[0].lower() if text.startswith("/") else ""
        if command not in ("/start", "/digest"):
            return None
        async with self.sessionmaker() as s:
            sub = await repo.upsert_subscriber(
                s, user_id=user["id"], chat_id=chat["id"], language=lang_for(user.get("language_code"))
            )
            if command == "/start":
                return None  # the regular welcome reply follows
            body, markup = settings_view(sub)
        return [_send(chat["id"], body, markup)]

    async def _on_callback(self, cq: dict[str, Any]) -> list[Call] | None:
        data = cq.get("data") or ""
        if not data.startswith("dg:"):
            return None
        msg = cq.get("message") or {}
        chat_id = (msg.get("chat") or {}).get("id")
        user_id = (cq.get("from") or {}).get("id")
        answer_text = None
        calls: list[Call] = []
        async with self.sessionmaker() as s:
            sub = await repo.get_subscriber(s, user_id) if user_id else None
            if sub is None and user_id and chat_id:
                sub = await repo.upsert_subscriber(s, user_id=user_id, chat_id=chat_id, language="ru")
            if sub is None:
                return [("answerCallbackQuery", {"callback_query_id": cq.get("id")})]
            parts = data.split(":")
            action = parts[1] if len(parts) > 1 else ""
            now = datetime.now(timezone.utc)
            if action == "on":
                sub.digest_enabled = not sub.digest_enabled
                if sub.digest_enabled:
                    sub.last_digest_at = now  # start with the next delivery time, not a missed one
                    if not sub.digest_hours:
                        sub.digest_hours = [9, 19]
                answer_text = "Дайджест включён" if sub.digest_enabled else "Дайджест выключен"
            elif action == "h" and len(parts) == 3 and parts[2].isdigit() and int(parts[2]) in HOUR_CHOICES:
                h = int(parts[2])
                hours = [int(x) for x in (sub.digest_hours or [])]
                sub.digest_hours = sorted(set(hours) ^ {h})
                if h not in hours:
                    sub.last_digest_at = max(sub.last_digest_at or now, now)
            elif action == "c" and len(parts) == 3 and parts[2] in _CAT_CODE:
                cat = _CAT_CODE[parts[2]]
                cats = list(sub.digest_categories or [])
                if cat in cats and len(cats) > 1:
                    cats.remove(cat)
                elif cat in cats:
                    answer_text = "Нужна хотя бы одна тема"
                else:
                    cats.append(cat)
                sub.digest_categories = cats
            elif action == "tz" and len(parts) == 3 and parts[2] in "+-":
                step = 60 if parts[2] == "+" else -60
                sub.tz_offset_minutes = max(-720, min(840, sub.tz_offset_minutes + step))
                sub.last_digest_at = now
            elif action == "now":
                payload = await build_digest(s, sub, self.settings)
                if payload is None:
                    answer_text = "Пока нет новостей для дайджеста"
                else:
                    payload["chat_id"] = chat_id or sub.chat_id
                    calls.append(("sendMessage", payload))
            await s.commit()
            body, markup = settings_view(sub)
        answer: dict[str, Any] = {"callback_query_id": cq.get("id")}
        if answer_text:
            answer["text"] = answer_text
        result: list[Call] = [("answerCallbackQuery", answer)]
        if action not in ("now", "noop") and chat_id:
            result.append(
                ("editMessageText", {"chat_id": chat_id, "message_id": msg.get("message_id"), "text": body,
                                     "parse_mode": "HTML", "reply_markup": markup})
            )
        return result + calls
