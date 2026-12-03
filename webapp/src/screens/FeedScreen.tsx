import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ActiveSourcePills, CategoryChips, FilterButton, FilterSheet, SearchBar } from "../components/FeedControls";
import { CompactCard, FeaturedCard, TopCard } from "../components/ArticleCard";
import { RefreshIcon, SearchIcon } from "../components/Icons";
import { Brand } from "../components/Navigation";
import { CompactSkeleton, ErrorView, FeaturedSkeleton, PrimaryButton, StateView } from "../components/States";
import { api } from "../lib/api";
import { t } from "../lib/i18n";
import { navigate, restoreScroll } from "../lib/router";
import { filters, previousVisit, setFeedOrder, useFilters, usePrefs } from "../lib/store";
import { haptic } from "../lib/telegram";
import { useOnline } from "../lib/useOnline";

const PAGE = 20;

export function FeedScreen() {
  const f = useFilters();
  const p = usePrefs();
  const online = useOnline();
  const [sheet, setSheet] = useState(false);
  const sources = useQuery({ queryKey: ["sources"], queryFn: ({ signal }) => api.sources(signal), staleTime: 120_000 });

  const feed = useInfiniteQuery({
    queryKey: ["articles", f.category, f.sources, f.q.trim(), f.sort, p.hiddenSources, p.muted],
    queryFn: ({ pageParam, signal }) =>
      api.articles(
        { category: f.category, sources: f.sources, q: f.q, sort: f.sort, cursor: pageParam, limit: PAGE, ...p },
        signal,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.meta?.next_cursor ?? undefined,
    staleTime: 60_000,
    refetchInterval: 5 * 60_000, // keep an open feed fresh without user action
    maxPages: 15,
  });

  const all = feed.data?.pages.flatMap((pg) => pg.data) ?? [];
  const searching = Boolean(f.q.trim());
  const plainFeed = !searching && f.sources.length === 0 && f.sort === "newest";
  const top = useQuery({
    queryKey: ["top", f.category, p.hiddenSources, p.muted],
    queryFn: ({ signal }) => api.top({ category: f.category, ...p }, signal),
    enabled: plainFeed,
    staleTime: 120_000,
    refetchInterval: 5 * 60_000,
  });
  const topItems = plainFeed ? (top.data?.data ?? []) : [];
  const showTop = topItems.length >= 2;
  // Featured slot: the newest story among the first few that has a real image.
  // (prefer properly dated items; never feature a story without a picture)
  // (the "Top now" carousel takes this place when there is one)
  const featureOn = !searching && f.sort === "newest" && !showTop;
  let featuredIdx = featureOn ? all.findIndex((a) => a.image_url && !a.published_estimated) : -1;
  if (featuredIdx < 0 && featureOn) featuredIdx = all.findIndex((a) => a.image_url);
  const showFeatured = featuredIdx >= 0;
  const items = showFeatured ? [all[featuredIdx], ...all.filter((_, i) => i !== featuredIdx)] : all;

  const rest = showFeatured ? items.slice(1) : items;
  // "new since last visit": count and a divider before the first already-seen story
  const since = plainFeed && previousVisit ? previousVisit : null;
  const firstOld = since ? rest.findIndex((a) => new Date(a.published_at).getTime() <= since) : -1;
  const newCount = since ? all.filter((a) => new Date(a.published_at).getTime() > since).length : 0;

  // swipe order on the article screen: the "Top now" cards first, then the feed
  useEffect(() => setFeedOrder([...new Set([...topItems, ...items].map((a) => a.id))]), [topItems, items]);

  // scroll restoration: once cached content is on screen
  const restored = useRef(false);
  useLayoutEffect(() => {
    if (!restored.current && items.length) {
      restored.current = true;
      restoreScroll();
    }
  }, [items.length]);

  // infinite scroll
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && feed.hasNextPage && !feed.isFetchingNextPage) feed.fetchNextPage();
      },
      { rootMargin: "800px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [feed.hasNextPage, feed.isFetchingNextPage, feed.fetchNextPage]);

  const refresh = async () => {
    haptic.tap();
    window.scrollTo({ top: 0, behavior: "smooth" });
    await feed.refetch();
  };

  return (
    <div className="screen-enter">
      <header className="glass sticky top-0 z-20 -mx-4 border-b border-line px-4 pt-safe lg:-mx-8 lg:px-8">
        <div className="flex h-[52px] items-center justify-between lg:hidden">
          <Brand />
          <button
            type="button"
            onClick={refresh}
            aria-label={t("refresh")}
            className="press grid h-10 w-10 place-items-center rounded-full text-muted"
          >
            <RefreshIcon size={20} className={feed.isRefetching && !feed.isFetchingNextPage ? "animate-spin" : ""} />
          </button>
        </div>
        <div className="flex gap-2 pb-3 lg:pt-6">
          <SearchBar />
          <FilterButton onClick={() => setSheet(true)} />
          <button
            type="button"
            onClick={refresh}
            aria-label={t("refresh")}
            className="press hidden h-11 w-11 shrink-0 place-items-center rounded-[14px] border border-line bg-surface text-muted lg:grid"
          >
            <RefreshIcon size={19} className={feed.isRefetching && !feed.isFetchingNextPage ? "animate-spin" : ""} />
          </button>
        </div>
        <div className="flex flex-col gap-2.5 pb-3">
          <CategoryChips />
          <ActiveSourcePills sources={sources.data?.data ?? []} />
          {p.hiddenSources.length + p.muted.length > 0 && (
            <button
              type="button"
              onClick={() => navigate("/sources", { replace: true })}
              className="self-start rounded-full border border-line px-3 py-1 text-[12.5px] text-muted"
            >
              {t("myFeedActive", { n: p.hiddenSources.length + p.muted.length })} · <span className="text-accent-ink">{t("edit")}</span>
            </button>
          )}
        </div>
      </header>

      {!online && items.length > 0 && (
        <div className="fade-in mt-3 rounded-[14px] border border-warn/30 bg-warn/10 px-4 py-2.5 text-[13px] text-warn">
          {t("offlineTitle")}
        </div>
      )}

      <main className="pt-4">
        {feed.isPending ? (
          <FeedSkeleton />
        ) : feed.isError && !items.length ? (
          <ErrorView error={feed.error} onRetry={() => feed.refetch()} />
        ) : items.length === 0 ? (
          searching ? (
            <StateView icon={<SearchIcon size={28} />} title={t("emptySearchTitle", { q: f.q.trim() })} text={t("emptySearchText")} />
          ) : (
            <StateView
              icon={<SearchIcon size={28} />}
              title={t("emptyFeedTitle")}
              text={t("emptyFeedText")}
              action={
                (f.category || f.sources.length > 0) && (
                  <PrimaryButton onClick={() => filters.set({ category: null, sources: [] })}>{t("clear")}</PrimaryButton>
                )
              }
            />
          )
        ) : (
          <>
            {showTop && (
              <section className="mb-4 lg:mb-6" aria-label={t("topNow")}>
                <div className="mb-2.5 flex items-baseline gap-2 px-1">
                  <h2 className="font-display shrink-0 text-[19px] font-bold tracking-[-0.015em] whitespace-nowrap">{t("topNow")}</h2>
                  <span className="min-w-0 truncate text-[12.5px] text-faint">{t("topNowHint")}</span>
                </div>
                <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 lg:mx-0 lg:scroll-px-0 lg:px-0">
                  {topItems.map((a, i) => (
                    <TopCard key={a.id} article={a} rank={i + 1} />
                  ))}
                </div>
              </section>
            )}
            {newCount > 0 && (
              <div className="mb-1 px-1 text-[13px] font-semibold text-accent-ink">{t("newSinceVisit", { n: newCount >= all.length && feed.hasNextPage ? `${newCount}+` : newCount })}</div>
            )}
            {showFeatured && (
              <div className="mb-3 lg:mb-5">
                <FeaturedCard article={items[0]} />
              </div>
            )}
            {showFeatured && <h2 className="mt-5 mb-1 px-1 text-[13px] font-semibold tracking-[0.1em] text-faint uppercase lg:hidden">{t("newStories")}</h2>}
            <div className="flex flex-col lg:grid lg:grid-cols-2 lg:gap-3 2xl:grid-cols-3">
              {rest.map((a, i) => (
                <Fragment key={a.id}>
                  {i === firstOld && i > 0 && (
                    <div className="my-2 flex items-center gap-3 px-1 text-[12px] font-semibold tracking-[0.06em] text-faint uppercase lg:col-span-full">
                      <span className="h-px flex-1 bg-line" />
                      {t("leftOffHere")}
                      <span className="h-px flex-1 bg-line" />
                    </div>
                  )}
                  <CompactCard article={a} />
                </Fragment>
              ))}
            </div>
            <div ref={sentinel} className="h-px" />
            <div className="py-8 text-center text-[13px] text-faint">
              {feed.isFetchingNextPage ? (
                <div className="flex flex-col">
                  <CompactSkeleton />
                  <CompactSkeleton />
                </div>
              ) : feed.isError ? (
                <button type="button" onClick={() => feed.fetchNextPage()} className="text-accent-ink">
                  {t("retry")}
                </button>
              ) : !feed.hasNextPage ? (
                t("endOfFeed")
              ) : null}
            </div>
          </>
        )}
      </main>
      <FilterSheet open={sheet} onClose={() => setSheet(false)} />
    </div>
  );
}

function FeedSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <FeaturedSkeleton />
      <div className="mt-4 flex flex-col lg:grid lg:grid-cols-2 lg:gap-3">
        {Array.from({ length: 6 }, (_, i) => (
          <CompactSkeleton key={i} />
        ))}
      </div>
    </div>
  );
}
