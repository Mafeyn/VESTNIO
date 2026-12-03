import { memo, type MouseEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Article } from "../lib/api";
import { relativeTime, sourcesLabel, storySources, t } from "../lib/i18n";
import { navigate } from "../lib/router";
import { markRead, toggleBookmark, useIsRead, useIsSaved } from "../lib/store";
import { haptic } from "../lib/telegram";
import { ArticleImage } from "./ArticleImage";
import { CategoryTag } from "./Category";
import { BookmarkIcon } from "./Icons";

function useOpenArticle(article: Article) {
  const qc = useQueryClient();
  return () => {
    // detail screen renders instantly from the feed item, then refreshes in background
    qc.setQueryData(["article", article.id], (old: Article | undefined) => old ?? article);
    markRead(article.id);
    haptic.tap();
    navigate(`/article/${article.id}`);
  };
}

/** "◉◉◉ 4 источника" — shown when several sources reported the same news. */
export function StoryBadge({ article, className = "" }: { article: Article; className?: string }) {
  const names = article.story?.sources ?? [];
  if (names.length < 2) return null;
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1.5 text-[12px] font-medium text-accent-ink ${className}`}
      title={names.join(", ")}
    >
      <span className="flex shrink-0 -space-x-1.5">
        {names.slice(0, 3).map((n) => (
          <span
            key={n}
            className="grid h-[18px] w-[18px] place-items-center rounded-full border-2 border-[var(--bg)] bg-accent-soft text-[9px] font-bold text-accent-ink"
          >
            {n.replace(/^The /, "").slice(0, 1).toUpperCase()}
          </span>
        ))}
      </span>
      <span className="truncate">{sourcesLabel(names.length)}</span>
    </span>
  );
}

export function BookmarkButton({ article, className = "" }: { article: Article; className?: string }) {
  const saved = useIsSaved(article.id);
  const onClick = (e: MouseEvent) => {
    e.stopPropagation();
    toggleBookmark(article);
    haptic.select();
  };
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={saved}
      aria-label={saved ? t("unsave") : t("save")}
      className={`press -m-2 grid h-10 w-10 shrink-0 place-items-center rounded-full ${saved ? "text-accent-ink" : "text-faint hover:text-muted"} ${className}`}
    >
      <BookmarkIcon size={20} filled={saved} />
    </button>
  );
}

function Meta({ article }: { article: Article }) {
  return (
    <div className="flex min-w-0 items-center gap-1.5 text-[12.5px] text-muted">
      <span className="truncate font-medium text-text/85">{article.source.name}</span>
      <span className="text-faint">·</span>
      <time
        dateTime={article.published_at}
        title={article.published_estimated ? t("firstSeen") : undefined}
        className="shrink-0 tabular-nums"
      >
        {relativeTime(article.published_at)}
      </time>
    </div>
  );
}

export const FeaturedCard = memo(function FeaturedCard({ article }: { article: Article }) {
  const open = useOpenArticle(article);
  return (
    <article
      onClick={open}
      className="card press group cursor-pointer overflow-hidden rounded-[22px] lg:grid lg:grid-cols-[1.35fr_1fr]"
      aria-label={article.title}
    >
      <ArticleImage
        src={article.image_url}
        source={article.source.name}
        category={article.category}
        className="aspect-[16/9] w-full lg:aspect-auto lg:h-full lg:min-h-[340px]"
        eager
      />
      <div className="flex flex-col gap-2.5 p-4 pb-3.5 sm:p-5 lg:justify-center lg:gap-3.5 lg:p-8">
        <div className="flex items-center justify-between">
          <span className="rounded-full bg-accent-soft px-2.5 py-1 text-[11px] font-semibold tracking-[0.08em] text-accent-ink uppercase">
            {t("topStory")}
          </span>
          <CategoryTag category={article.category} />
        </div>
        <h2 className="font-display text-[21px] leading-[1.22] font-semibold tracking-[-0.015em] text-balance sm:text-[24px]">
          <a href={article.url} onClick={(e) => e.preventDefault()} className="outline-none">
            {article.title}
          </a>
        </h2>
        {article.summary && <p className="line-clamp-3 text-[14.5px] leading-[1.5] text-muted">{article.summary}</p>}
        <StoryBadge article={article} />
        <div className="mt-0.5 flex items-center justify-between gap-3">
          <Meta article={article} />
          <BookmarkButton article={article} />
        </div>
      </div>
    </article>
  );
});

export const CompactCard = memo(function CompactCard({ article, dense = false }: { article: Article; dense?: boolean }) {
  const open = useOpenArticle(article);
  const seen = useIsRead(article.id);
  if (dense) return <DenseRow article={article} seen={seen} open={open} />;
  return (
    <article
      onClick={open}
      className={`press group flex cursor-pointer gap-3.5 rounded-[18px] p-3 transition-[background-color,opacity] hover:bg-surface sm:card ${seen ? "opacity-55" : ""}`}
      aria-label={article.title}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <CategoryTag category={article.category} />
        <h3 className="line-clamp-3 text-[15.5px] leading-[1.32] font-semibold tracking-[-0.008em] text-pretty">
          {article.title}
        </h3>
        {!article.image_url && article.summary && (
          <p className="line-clamp-2 text-[13.5px] leading-[1.45] text-muted">{article.summary}</p>
        )}
        <StoryBadge article={article} />
        <div className="mt-auto flex items-center justify-between gap-2 pt-0.5">
          <Meta article={article} />
          <BookmarkButton article={article} />
        </div>
      </div>
      {/* no picture from the publisher → text-only card (no empty placeholder square) */}
      {article.image_url && (
        <ArticleImage
          src={article.image_url}
          source={article.source.name}
          category={article.category}
          className="h-[92px] w-[92px] shrink-0 rounded-[14px] sm:h-[104px] sm:w-[124px]"
          sizes="sm"
          hideOnError
        />
      )}
    </article>
  );
});

/** Card of the "Top now" carousel: picture, headline, who's reporting. */
export const TopCard = memo(function TopCard({ article, rank }: { article: Article; rank: number }) {
  const open = useOpenArticle(article);
  const names = article.story?.sources ?? [article.source.name];
  return (
    <article
      onClick={open}
      className="card press relative flex w-[78vw] max-w-[300px] shrink-0 cursor-pointer snap-start flex-col overflow-hidden rounded-[20px] lg:w-[280px]"
      aria-label={article.title}
    >
      {article.image_url ? (
        <ArticleImage
          src={article.image_url}
          source={article.source.name}
          category={article.category}
          className="aspect-[16/8] w-full"
          sizes="sm"
          hideOnError
        />
      ) : (
        <div className="h-12" />
      )}
      <span className="absolute top-2.5 left-2.5 grid h-7 min-w-7 place-items-center rounded-full bg-black/55 px-2 text-[13px] font-bold text-white backdrop-blur">
        {rank}
      </span>
      <div className="flex flex-1 flex-col gap-1.5 p-3.5">
        <h3 className={`text-[15px] leading-[1.3] font-semibold tracking-[-0.008em] ${article.image_url ? "line-clamp-3" : "line-clamp-6"}`}>
          {article.title}
        </h3>
        <div className="mt-auto flex items-center justify-between gap-2 pt-1 text-[12px]">
          <span className="truncate font-medium text-accent-ink">{storySources(names)}</span>
          <span className="shrink-0 text-faint tabular-nums">{relativeTime(article.story?.updated_at ?? article.published_at)}</span>
        </div>
      </div>
    </article>
  );
});

/** List view row: headline and meta only — many stories per screen. */
function DenseRow({ article, seen, open }: { article: Article; seen: boolean; open: () => void }) {
  const n = article.story?.sources.length ?? 0;
  return (
    <article
      onClick={open}
      className={`press flex cursor-pointer items-start gap-3 border-b border-line px-1 py-2.5 last:border-0 ${seen ? "opacity-55" : ""}`}
      aria-label={article.title}
    >
      <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: `var(--c-${article.category})` }} />
      <div className="min-w-0 flex-1">
        <h3 className="line-clamp-2 text-[14.5px] leading-[1.32] font-medium">{article.title}</h3>
        <div className="mt-1 flex items-center gap-1.5 text-[12px] text-muted">
          <span className="truncate">{article.source.name}</span>
          {n > 1 && <span className="shrink-0 font-medium text-accent-ink">+{n - 1}</span>}
          <span className="text-faint">·</span>
          <span className="shrink-0 tabular-nums">{relativeTime(article.published_at)}</span>
        </div>
      </div>
    </article>
  );
}

/** A big story (3+ sources): wide picture, headline, who's reporting. */
export const StoryCard = memo(function StoryCard({ article }: { article: Article }) {
  const open = useOpenArticle(article);
  const seen = useIsRead(article.id);
  const names = article.story?.sources ?? [];
  return (
    <article
      onClick={open}
      className={`card press my-1.5 cursor-pointer overflow-hidden rounded-[20px] lg:my-0 ${seen ? "opacity-55" : ""}`}
      aria-label={article.title}
    >
      {article.image_url && (
        <ArticleImage
          src={article.image_url}
          source={article.source.name}
          category={article.category}
          className="aspect-[2/1] w-full"
          hideOnError
        />
      )}
      <div className="flex flex-col gap-2 p-4 pb-3">
        <div className="flex items-center justify-between gap-2">
          <CategoryTag category={article.category} />
          <span className="text-[12px] text-faint tabular-nums">
            {article.story?.updated_at ? t("updatedAgo", { t: relativeTime(article.story.updated_at) }) : relativeTime(article.published_at)}
          </span>
        </div>
        <h3 className="text-[17px] leading-[1.28] font-semibold tracking-[-0.01em] text-pretty">{article.title}</h3>
        <div className="flex items-center justify-between gap-2">
          <StoryBadge article={article} />
          <BookmarkButton article={article} />
        </div>
        <p className="truncate text-[12.5px] text-muted">{names.join(" · ")}</p>
      </div>
    </article>
  );
});
