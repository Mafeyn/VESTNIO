import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ActiveSourcePills, CategoryChips, FilterButton, FilterSheet, SearchBar } from "../components/FeedControls";
import { CompactCard, FeaturedCard, StoryCard, TopCard } from "../components/ArticleCard";
import { CATEGORIES } from "../components/Category";
import { CardsIcon, ListIcon, RefreshIcon, SearchIcon } from "../components/Icons";
import { Brand } from "../components/Navigation";
import { CompactSkeleton, ErrorView, FeaturedSkeleton, PrimaryButton, StateView } from "../components/States";
import { api, type Article, type CategoryId } from "../lib/api";
import { t, timeBucket } from "../lib/i18n";
import { navigate, restoreScroll } from "../lib/router";
import { filters, prefs, previousVisit, recentReadIds, setFeedOrder, useFilters, usePrefs, useReadCount } from "../lib/store";
import { haptic } from "../lib/telegram";
import { useOnline } from "../lib/useOnline";

const PAGE = 20;
const FOR_YOU_AFTER = 6; // "For you" carousel goes after this many feed items
const MIN_READS_FOR_YOU = 3;

export function FeedScreen() {
  const f = useFilters();
  const p = usePrefs();
  const online = useOnline();
  const readCount = useReadCount();
  const [sheet, setSheet] = useState(false);
  const sources = useQuery({ queryKey: ["sources"], queryFn: ({ signal }) => api.sources(signal), staleTime: 120_000 });
  const feedPrefs = { hiddenSources: p.hiddenSources, muted: p.muted };

  const feed = useInfiniteQuery({
    queryKey: ["articles", f.category, f.sources, f.q.trim(), f.sort, p.hiddenSources, p.muted],
    queryFn: ({ pageParam, signal }) =>
      api.articles(
        { category: f.category, sources: f.sources, q: f.q, sort: f.sort, cursor: pageParam, limit: PAGE, ...feedPrefs },
        signal,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.meta?.next_cursor ?? undefined,
    staleTime: 60_000,
    refetchInterval: 5 * 60_000, // keep an open feed fresh without user action
    maxPages: 15,
  });

  // the smart order can move a story between pages while scrolling: show each once
  const all = useMemo(() => {
    const seen = new Set<number>();
    return (feed.data?.pages.flatMap((pg) => pg.data) ?? []).filter((a) => !seen.has(a.id) && seen.add(a.id));
  }, [feed.data]);

  const searching = Boolean(f.q.trim());
  const timeOrdered = f.sort === "smart" || f.sort === "newest";
  const plainFeed = !searching && f.sources.length === 0 && timeOrdered;

  // ---- Top now (with its own topic tabs on the "All" feed)
  const [topCat, setTopCat] = useState<CategoryId | null>(f.category);
  useEffect(() => setTopCat(f.category), [f.category]);
  const top = useQuery({
    queryKey: ["top", topCat, p.hiddenSources, p.muted],
    queryFn: ({ signal }) => api.top({ category: topCat, ...feedPrefs }, signal),
    enabled: plainFeed,
    staleTime: 120_000,
    refetchInterval: 5 * 60_000,
    placeholderData: (prev) => prev,
  });
  const topItems = plainFeed ? (top.data?.data ?? []) : [];
  const showTop = plainFeed && (topItems.length >= 2 || topCat !== f.category);

  // ---- For you: from the ids of articles opened on this device
  const readIds = useMemo(() => recentReadIds(), [readCount >= MIN_READS_FOR_YOU ? Math.floor(readCount / 3) : 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const forYou = useQuery({
    queryKey: ["foryou", readIds.join(","), p.hiddenSources, p.muted],
    queryFn: ({ signal }) => api.forYou(readIds, feedPrefs, signal),
    enabled: plainFeed && !f.category && readIds.length >= MIN_READS_FOR_YOU,
    staleTime: 5 * 60_000,
  });
  const forYouItems = plainFeed && !f.category ? (forYou.data?.data ?? []) : [];

  // Featured slot (only when there is no "Top now"): newest story with a real picture.
  const featureOn = !searching && timeOrdered && !showTop && !p.compact;
  let featuredIdx = featureOn ? all.findIndex((a) => a.image_url && !a.published_estimated) : -1;
  if (featuredIdx < 0 && featureOn) featuredIdx = all.findIndex((a) => a.image_url);
  const showFeatured = featuredIdx >= 0;
  const items = showFeatured ? [all[featuredIdx], ...all.filter((_, i) => i !== featuredIdx)] : all;
  // stories already shown in the "Top now" carousel aren't repeated right under it
  const inTop = new Set(showTop ? topItems.map((a) => a.id) : []);
  const rest = (showFeatured ? items.slice(1) : items).filter((a) => !inTop.has(a.id));

  // "new since last visit": count and a divider before the first already-seen story
  const since = plainFeed && previousVisit ? previousVisit : null;
  const firstOld = since ? rest.findIndex((a) => new Date(a.published_at).getTime() <= since) : -1;
  const newCount = since ? all.filter((a) => new Date(a.published_at).getTime() > since).length : 0;

  // swipe order on the article screen: the carousels first, then the feed
  useEffect(
    () => setFeedOrder([...new Set([...topItems, ...items, ...forYouItems].map((a) => a.id))]),
    [topItems, items, forYouItems],
  );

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
  const toggleView = () => {
    haptic.select();
    prefs.set({ compact: !p.compact });
  };

  // time sections follow the sort key: the smart rank or the publication time
  const sectionOf = (a: Article) =>
    f.sort === "relevance" ? null : timeBucket(f.sort === "smart" ? (a.rank_at ?? a.published_at) : a.published_at);
  let lastSection: string | null = showFeatured && items[0] ? sectionOf(items[0]) : null;

  const renderCard = (a: Article) =>
    p.compact ? (
      <CompactCard article={a} dense />
    ) : a.image_url && (a.story?.sources.length ?? 0) >= 3 ? (
      <StoryCard article={a} />
    ) : (
      <CompactCard article={a} />
    );

  return (
    <div className="screen-enter">
      <header className="glass sticky top-0 z-20 -mx-4 border-b border-line px-4 pt-safe lg:-mx-8 lg:px-8">
        <div className="flex h-[52px] items-center justify-between lg:hidden">
          <Brand />
          <div className="flex items-center">
            <button
              type="button"
              onClick={toggleView}
              aria-label={p.compact ? t("cardView") : t("listView")}
              title={p.compact ? t("cardView") : t("listView")}
              className="press grid h-10 w-10 place-items-center rounded-full text-muted"
            >
              {p.compact ? <CardsIcon size={20} /> : <ListIcon size={20} />}
            </button>
            <button
              type="button"
              onClick={refresh}
              aria-label={t("refresh")}
              className="press grid h-10 w-10 place-items-center rounded-full text-muted"
            >
              <RefreshIcon size={20} className={feed.isRefetching && !feed.isFetchingNextPage ? "animate-spin" : ""} />
            </button>
          </div>
        </div>
        <div className="flex gap-2 pb-3 lg:pt-6">
          <SearchBar />
          <FilterButton onClick={() => setSheet(true)} />
          <button
            type="button"
            onClick={toggleView}
            aria-label={p.compact ? t("cardView") : t("listView")}
            title={p.compact ? t("cardView") : t("listView")}
            className="press hidden h-11 w-11 shrink-0 place-items-center rounded-[14px] border border-line bg-surface text-muted lg:grid"
          >
            {p.compact ? <CardsIcon size={19} /> : <ListIcon size={19} />}
          </button>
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
              <Carousel title={t("topNow")} hint={t("topNowHint")}>
                {!f.category && (
                  <div className="no-scrollbar -mx-4 mb-2.5 flex gap-1.5 overflow-x-auto px-4 lg:mx-0 lg:px-0">
                    {([null, ...CATEGORIES] as (CategoryId | null)[]).map((c) => (
                      <button
                        key={c ?? "all"}
                        type="button"
                        onClick={() => {
                          haptic.select();
                          setTopCat(c);
                        }}
                        className={`h-7 shrink-0 rounded-full px-3 text-[12.5px] font-medium transition-colors ${topCat === c ? "bg-accent-soft text-accent-ink" : "text-muted"}`}
                      >
                        {c ? t(c) : t("all")}
                      </button>
                    ))}
                  </div>
                )}
                <CarouselRow>
                  {topItems.length ? (
                    topItems.map((a, i) => <TopCard key={a.id} article={a} rank={i + 1} />)
                  ) : (
                    <p className="px-1 py-6 text-[13.5px] text-muted">{t("emptyFeedTitle")}</p>
                  )}
                </CarouselRow>
              </Carousel>
            )}
            {newCount > 0 && (
              <div className="mb-1 px-1 text-[13px] font-semibold text-accent-ink">
                {t("newSinceVisit", { n: newCount >= all.length && feed.hasNextPage ? `${newCount}+` : newCount })}
              </div>
            )}
            {showFeatured && (
              <div className="mb-3 lg:mb-5">
                {lastSection && <SectionTitle>{lastSection}</SectionTitle>}
                <FeaturedCard article={items[0]} />
              </div>
            )}
            <div className={p.compact ? "flex flex-col" : "flex flex-col lg:grid lg:grid-cols-2 lg:gap-3 2xl:grid-cols-3"}>
              {rest.map((a, i) => {
                const section = sectionOf(a);
                const head = section && section !== lastSection ? section : null;
                lastSection = section ?? lastSection;
                return (
                  <Fragment key={a.id}>
                    {head && <SectionTitle>{head}</SectionTitle>}
                    {i === firstOld && i > 0 && (
                      <div className="my-2 flex items-center gap-3 px-1 text-[12px] font-semibold tracking-[0.06em] text-faint uppercase lg:col-span-full">
                        <span className="h-px flex-1 bg-line" />
                        {t("leftOffHere")}
                        <span className="h-px flex-1 bg-line" />
                      </div>
                    )}
                    {renderCard(a)}
                    {i === FOR_YOU_AFTER - 1 && forYouItems.length >= 3 && (
                      <div className="my-3 lg:col-span-full">
                        <Carousel title={t("forYou")} hint={t("forYouHint")}>
                          <CarouselRow>
                            {forYouItems.map((r, k) => (
                              <TopCard key={r.id} article={r} rank={k + 1} />
                            ))}
                          </CarouselRow>
                        </Carousel>
                      </div>
                    )}
                  </Fragment>
                );
              })}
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

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h2 className="font-display mt-4 mb-1.5 px-1 text-[15px] font-semibold tracking-[-0.01em] text-muted first:mt-0 lg:col-span-full">
      {children}
    </h2>
  );
}

function Carousel({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <section className="mb-4 lg:mb-6" aria-label={title}>
      <div className="mb-2.5 flex items-baseline gap-2 px-1">
        <h2 className="font-display shrink-0 text-[19px] font-bold tracking-[-0.015em] whitespace-nowrap">{title}</h2>
        <span className="min-w-0 truncate text-[12.5px] text-faint">{hint}</span>
      </div>
      {children}
    </section>
  );
}

function CarouselRow({ children }: { children: ReactNode }) {
  return (
    <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 items-start gap-3 overflow-x-auto px-4 pb-1 lg:mx-0 lg:scroll-px-0 lg:px-0">
      {children}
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
