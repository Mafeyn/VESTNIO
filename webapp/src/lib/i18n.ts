/** UI strings in English and Russian. Article text is never translated. */
import { uiLanguage } from "./telegram";

const en = {
  feed: "Feed",
  categories: "Categories",
  sources: "Sources",
  saved: "Saved",
  all: "All",
  gaming: "Gaming",
  world: "World",
  technology: "Technology",
  searchPlaceholder: "Search news",
  smart: "Smart",
  newest: "Newest",
  oldest: "Oldest",
  relevance: "Most relevant",
  filters: "Filters",
  allSources: "All sources",
  clear: "Clear",
  apply: "Show results",
  readOriginal: "Read on {source}",
  openInTelegram: "Open in Telegram",
  save: "Save",
  unsave: "Saved",
  topStory: "Top story",
  loadingMore: "Loading more…",
  endOfFeed: "You're all caught up",
  emptyFeedTitle: "No articles here yet",
  emptyFeedText: "Try another category or clear your filters.",
  emptySearchTitle: "Nothing matches “{q}”",
  emptySearchText: "Check the spelling or search for a shorter word.",
  emptySavedTitle: "No saved articles",
  emptySavedText: "Tap the bookmark on any story to keep it here. Saved stories stay on this device.",
  offlineTitle: "You're offline",
  errorTitle: "Couldn't load the news",
  errorText: "Check your connection and try again.",
  retry: "Try again",
  refresh: "Refresh",
  articlesToday: "{n} today",
  articlesTotal: "{n} articles",
  sourcesCount: "{n} sources",
  updated: "Updated {t}",
  never: "never",
  status_healthy: "Working",
  status_degraded: "Unstable",
  status_failing: "Failing",
  status_pending: "Waiting",
  status_disabled: "Off",
  every: "every {n} min",
  firstSeen: "first seen",
  excerptUnavailable: "The publisher doesn't offer an excerpt. Open the original to read the story.",
  notFound: "This article is no longer available.",
  backToFeed: "Back to feed",
  showInFeed: "Show in feed",
  justNow: "just now",
  newStories: "New stories",
  topNow: "Top now",
  topNowHint: "most sources are writing about",
  alsoReporting: "Also reported by",
  newSinceVisit: "New since your last visit: {n}",
  leftOffHere: "You left off here",
  myFeed: "My feed",
  myFeedHint: "Switch off sources and hide topics you don't want to see. Settings stay on this device.",
  myFeedActive: "My feed: {n} hidden",
  edit: "Edit",
  mutedTitle: "Hidden words",
  mutedHint: "Articles with these words are hidden. Word beginnings match too.",
  mutedPlaceholder: "Word or phrase",
  add: "Add",
  hideSource: "Hide source",
  showSource: "Show source",
  hidden: "Hidden",
  prevArticle: "Previous",
  nextArticle: "Next",
  forYou: "For you",
  forYouHint: "based on what you read",
  related: "More on this topic",
  now: "Now",
  today: "Today",
  yesterday: "Yesterday",
  listView: "List view",
  cardView: "Card view",
  sourcesShort: "{n} sources",
  updatedAgo: "updated {t}",
};

type Dict = typeof en;

const ru: Dict = {
  feed: "Лента",
  categories: "Категории",
  sources: "Источники",
  saved: "Закладки",
  all: "Все",
  gaming: "Игры",
  world: "Мир",
  technology: "Технологии",
  searchPlaceholder: "Поиск новостей",
  smart: "Умная лента",
  newest: "Сначала новые",
  oldest: "Сначала старые",
  relevance: "По релевантности",
  filters: "Фильтры",
  allSources: "Все источники",
  clear: "Сбросить",
  apply: "Показать",
  readOriginal: "Читать на {source}",
  openInTelegram: "Открыть в Telegram",
  save: "Сохранить",
  unsave: "Сохранено",
  topStory: "Главное",
  loadingMore: "Загружаем ещё…",
  endOfFeed: "Вы всё прочитали",
  emptyFeedTitle: "Здесь пока нет статей",
  emptyFeedText: "Выберите другую категорию или сбросьте фильтры.",
  emptySearchTitle: "По запросу «{q}» ничего нет",
  emptySearchText: "Проверьте написание или попробуйте слово короче. Статьи на языке оригинала.",
  emptySavedTitle: "Нет сохранённых статей",
  emptySavedText: "Нажмите на закладку у любой новости, чтобы сохранить её. Закладки хранятся на этом устройстве.",
  offlineTitle: "Нет подключения",
  errorTitle: "Не удалось загрузить новости",
  errorText: "Проверьте соединение и попробуйте ещё раз.",
  retry: "Повторить",
  refresh: "Обновить",
  articlesToday: "{n} за сутки",
  articlesTotal: "{n} статей",
  sourcesCount: "{n} источников",
  updated: "Обновлено {t}",
  never: "никогда",
  status_healthy: "Работает",
  status_degraded: "Нестабилен",
  status_failing: "Ошибка",
  status_pending: "Ожидание",
  status_disabled: "Выключен",
  every: "каждые {n} мин",
  firstSeen: "обнаружено",
  excerptUnavailable: "Издатель не предоставляет описание. Откройте оригинал, чтобы прочитать новость.",
  notFound: "Эта статья больше недоступна.",
  backToFeed: "Вернуться в ленту",
  showInFeed: "Показать в ленте",
  justNow: "только что",
  newStories: "Свежие новости",
  topNow: "Главное сейчас",
  topNowHint: "о чём пишет больше всего источников",
  alsoReporting: "Также пишут",
  newSinceVisit: "Новых с прошлого визита: {n}",
  leftOffHere: "Вы остановились здесь",
  myFeed: "Моя лента",
  myFeedHint: "Выключайте источники и скрывайте темы, которые не хотите видеть. Настройки хранятся на этом устройстве.",
  myFeedActive: "Моя лента: скрыто {n}",
  edit: "Изменить",
  mutedTitle: "Скрытые слова",
  mutedHint: "Новости с этими словами не показываются. Работает и по началу слова: «политик» скроет «политика» и «политики».",
  mutedPlaceholder: "Слово или фраза",
  add: "Добавить",
  hideSource: "Скрыть источник",
  showSource: "Показать источник",
  hidden: "Скрыт",
  prevArticle: "Предыдущая",
  nextArticle: "Следующая",
  forYou: "Для вас",
  forYouHint: "по тому, что вы читаете",
  related: "Ещё по теме",
  now: "Сейчас",
  today: "Сегодня",
  yesterday: "Вчера",
  listView: "Списком",
  cardView: "Карточками",
  sourcesShort: "{n} источн.",
  updatedAgo: "обновлено {t}",
};

export const locale = uiLanguage().toLowerCase().startsWith("ru") ? "ru" : "en";
const dict: Dict = locale === "ru" ? ru : en;
document.documentElement.lang = locale;

export type Key = keyof Dict;

export function t(key: Key, vars?: Record<string, string | number>): string {
  let s = dict[key];
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
  return s;
}

const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto", style: "short" });
const abs = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const full = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeStyle: "short" });

/** "5 min ago", "3 hr ago", then an absolute date after a week. Input is UTC ISO. */
export function relativeTime(iso: string | null, now = Date.now()): string {
  if (!iso) return t("never");
  const diff = (new Date(iso).getTime() - now) / 1000;
  const a = Math.abs(diff);
  if (a < 60) return t("justNow");
  if (a < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (a < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  if (a < 7 * 86400) return rtf.format(Math.round(diff / 86400), "day");
  return abs.format(new Date(iso));
}

const plural = new Intl.PluralRules(locale);
const SOURCE_FORMS: Record<string, Partial<Record<Intl.LDMLPluralRule, string>>> = {
  ru: { one: "источник", few: "источника", many: "источников", other: "источника" },
  en: { one: "source", other: "sources" },
};

/** "3 источника", "5 источников", "2 sources" */
export function sourcesLabel(n: number): string {
  const forms = SOURCE_FORMS[locale];
  return `${n} ${forms[plural.select(n)] ?? forms.other}`;
}

/** "ТАСС, РБК +3" */
export function storySources(names: string[], shown = 2): string {
  const more = names.length - shown;
  return names.slice(0, shown).join(", ") + (more > 0 ? ` +${more}` : "");
}

const dayFmt = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long" });

/** Feed section of a timestamp: "Now" (< 3 h), "Today", "Yesterday", "2 December". */
export function timeBucket(iso: string, now = Date.now()): string {
  const d = new Date(iso);
  if (now - d.getTime() < 3 * 3600_000) return t("now");
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  if (d >= today) return t("today");
  if (d.getTime() >= today.getTime() - 86400_000) return t("yesterday");
  return dayFmt.format(d);
}

export function fullDate(iso: string): string {
  return full.format(new Date(iso));
}
