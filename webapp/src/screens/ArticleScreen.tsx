import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, type TouchEvent } from "react";
import { BookmarkButton } from "../components/ArticleCard";
import { ArticleImage } from "../components/ArticleImage";
import { CategoryTag } from "../components/Category";
import { ChevronLeft, ChevronRight, ExternalIcon } from "../components/Icons";
import { ErrorView, PrimaryButton, StateView } from "../components/States";
import { ApiError, api, type Article } from "../lib/api";
import { fullDate, relativeTime, sourcesLabel, t } from "../lib/i18n";
import { back, navigate } from "../lib/router";
import { feedNeighbours, markRead, useBookmarks } from "../lib/store";
import { haptic, isTelegram, isTelegramUrl, openExternal, setBackButton } from "../lib/telegram";

export function ArticleScreen({ id }: { id: number }) {
  const saved = useBookmarks().find((b) => b.id === id);
  const q = useQuery({
    queryKey: ["article", id],
    queryFn: ({ signal }) => api.article(id, signal).then((r) => r.data),
    placeholderData: saved, // bookmarks open instantly, even offline
    staleTime: 5 * 60_000,
  });

  useEffect(() => setBackButton(back), []); // native Telegram BackButton
  useEffect(() => markRead(id), [id]);

  // swipe left/right → next/previous story of the feed
  const qc = useQueryClient();
  const { prev, next } = feedNeighbours(id);
  const go = (target: number | null) => {
    if (target == null) return;
    haptic.select();
    const cached = qc
      .getQueriesData<{ pages: { data: Article[] }[] }>({ queryKey: ["articles"] })
      .flatMap(([, d]) => d?.pages.flatMap((pg) => pg.data) ?? [])
      .find((a) => a.id === target);
    if (cached) qc.setQueryData(["article", target], (old: Article | undefined) => old ?? cached);
    navigate(`/article/${target}`, { replace: true });
  };
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: TouchEvent) => {
    const p = e.touches[0];
    touch.current = { x: p.clientX, y: p.clientY };
  };
  const onTouchEnd = (e: TouchEvent) => {
    const start = touch.current;
    touch.current = null;
    if (!start) return;
    const p = e.changedTouches[0];
    const dx = p.clientX - start.x;
    const dy = p.clientY - start.y;
    if (Math.abs(dx) > 80 && Math.abs(dx) > Math.abs(dy) * 2) go(dx < 0 ? next : prev);
  };

  const story = useQuery({
    queryKey: ["story", q.data?.story?.id],
    queryFn: ({ signal }) => api.story(q.data!.story!.id, signal).then((r) => r.data),
    enabled: Boolean(q.data?.story?.id),
    staleTime: 120_000,
  });
  const others = (story.data ?? []).filter((o) => o.id !== id);
  const related = useQuery({
    queryKey: ["related", id],
    queryFn: ({ signal }) => api.related(id, signal).then((r) => r.data),
    enabled: Boolean(q.data),
    staleTime: 5 * 60_000,
  });
  const openOther = (o: Article) => {
    haptic.tap();
    qc.setQueryData(["article", o.id], (old: Article | undefined) => old ?? o);
    navigate(`/article/${o.id}`);
  };

  const a = q.data;
  if (!a) {
    if (q.isError) {
      const gone = q.error instanceof ApiError && q.error.status === 404;
      return gone ? (
        <StateView title={t("notFound")} icon={<ChevronLeft size={28} />} action={<PrimaryButton onClick={back}>{t("backToFeed")}</PrimaryButton>} />
      ) : (
        <ErrorView error={q.error} onRetry={() => q.refetch()} />
      );
    }
    return <ArticleSkeleton />;
  }

  const read = () => {
    haptic.tap();
    openExternal(a.url);
  };
  let host = a.source.name;
  try {
    host = new URL(a.url).hostname.replace(/^www\./, "");
  } catch {
    /* keep source name */
  }

  return (
    <article
      className="screen-enter mx-auto w-full max-w-[720px] pt-safe pb-10"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      {!isTelegram && (
        <button type="button" onClick={back} className="mt-4 -ml-2 inline-flex h-10 items-center gap-1 rounded-full pr-3 pl-1 text-[14px] text-muted hover:text-text">
          <ChevronLeft size={20} /> {t("feed")}
        </button>
      )}
      <ArticleImage
        src={a.image_url}
        alt=""
        source={a.source.name}
        category={a.category}
        eager
        className="-mx-4 mt-3 aspect-[16/9] sm:mx-0 sm:rounded-[22px]"
      />
      <div className="mt-5 flex items-center justify-between">
        <CategoryTag category={a.category} />
        <BookmarkButton article={a} />
      </div>
      <h1 className="font-display mt-2 text-[26px] leading-[1.18] font-bold tracking-[-0.022em] text-balance sm:text-[32px]">
        {a.title}
      </h1>
      <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13.5px] text-muted">
        <span className="font-semibold text-text">{a.source.name}</span>
        <span className="text-faint">·</span>
        <time dateTime={a.published_at} title={fullDate(a.published_at)}>
          {a.published_estimated ? `${t("firstSeen")} ` : ""}
          {relativeTime(a.published_at)}
        </time>
        {a.language && (
          <>
            <span className="text-faint">·</span>
            <span className="uppercase">{a.language.split("-")[0]}</span>
          </>
        )}
      </div>

      <div className="mt-6 border-t border-line pt-6">
        {a.summary ? (
          <p className="text-[17px] leading-[1.62] text-text/90" lang={a.language ?? undefined}>
            {a.summary}
          </p>
        ) : (
          <p className="text-[15px] leading-relaxed text-muted">{t("excerptUnavailable")}</p>
        )}
      </div>

      <button
        type="button"
        onClick={read}
        className="press mt-8 flex h-[54px] w-full items-center justify-center gap-2 rounded-[16px] bg-accent text-[16px] font-semibold text-white shadow-[0_14px_34px_-14px_var(--accent)]"
      >
        {isTelegramUrl(a.url) ? t("openInTelegram") : t("readOriginal", { source: a.source.name })}
        <ExternalIcon size={18} />
      </button>
      <p className="mt-3 text-center text-[12.5px] text-faint">{host}</p>

      {others.length > 0 && (
        <MiniList
          title={t("alsoReporting")}
          aside={sourcesLabel(new Set(story.data!.map((o) => o.source.name)).size)}
          items={others}
          onOpen={openOther}
        />
      )}
      {(related.data?.length ?? 0) > 0 && <MiniList title={t("related")} items={related.data!} onOpen={openOther} />}

      {(prev != null || next != null) && (
        <nav className="mt-8 grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={prev == null}
            onClick={() => go(prev)}
            className="press flex h-12 items-center justify-center gap-1 rounded-[14px] border border-line text-[14px] text-muted disabled:opacity-35"
          >
            <ChevronLeft size={18} /> {t("prevArticle")}
          </button>
          <button
            type="button"
            disabled={next == null}
            onClick={() => go(next)}
            className="press flex h-12 items-center justify-center gap-1 rounded-[14px] border border-line text-[14px] text-muted disabled:opacity-35"
          >
            {t("nextArticle")} <ChevronRight size={18} />
          </button>
        </nav>
      )}
    </article>
  );
}

function MiniList({
  title,
  aside,
  items,
  onOpen,
}: {
  title: string;
  aside?: string;
  items: Article[];
  onOpen: (a: Article) => void;
}) {
  return (
    <section className="mt-9">
      <h2 className="mb-2 flex items-baseline justify-between px-1">
        <span className="text-[13px] font-semibold tracking-[0.1em] text-faint uppercase">{title}</span>
        {aside && <span className="text-[12.5px] text-faint">{aside}</span>}
      </h2>
      <ul className="card overflow-hidden rounded-[18px]">
        {items.map((o) => (
          <li key={o.id} className="border-b border-line last:border-0">
            <button
              type="button"
              onClick={() => onOpen(o)}
              className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[12.5px] text-muted">
                  <span className="truncate font-semibold text-text/85">{o.source.name}</span>
                  <span className="text-faint">·</span>
                  <span className="shrink-0">{relativeTime(o.published_at)}</span>
                </div>
                <p className="mt-0.5 line-clamp-2 text-[14.5px] leading-[1.35]">{o.title}</p>
              </div>
              <ChevronRight size={18} className="mt-3 shrink-0 text-faint" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ArticleSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[720px] pt-safe" aria-busy="true">
      <div className="skeleton -mx-4 mt-3 aspect-[16/9] rounded-none sm:mx-0 sm:rounded-[22px]" />
      <div className="skeleton mt-6 h-3 w-24" />
      <div className="skeleton mt-4 h-8 w-11/12" />
      <div className="skeleton mt-2 h-8 w-2/3" />
      <div className="skeleton mt-5 h-4 w-1/2" />
      <div className="mt-8 flex flex-col gap-3">
        <div className="skeleton h-4 w-full" />
        <div className="skeleton h-4 w-full" />
        <div className="skeleton h-4 w-4/5" />
      </div>
    </div>
  );
}
