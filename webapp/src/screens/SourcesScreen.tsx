import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { CATEGORIES } from "../components/Category";
import { CloseIcon } from "../components/Icons";
import { ErrorView } from "../components/States";
import { api, type Source } from "../lib/api";
import { relativeTime, t } from "../lib/i18n";
import { navigate } from "../lib/router";
import { addMuted, filters, removeMuted, toggleHiddenSource, usePrefs } from "../lib/store";
import { haptic } from "../lib/telegram";
import { ScreenHeader } from "./ScreenHeader";

const STATUS_COLOR: Record<Source["status"], string> = {
  healthy: "var(--ok)",
  degraded: "var(--warn)",
  failing: "var(--bad)",
  pending: "var(--faint)",
  disabled: "var(--faint)",
};

export function SourcesScreen() {
  const prefs = usePrefs();
  const q = useQuery({
    queryKey: ["sources"],
    queryFn: ({ signal }) => api.sources(signal),
    staleTime: 60_000,
    refetchInterval: 60_000,
  });

  const open = (s: Source) => {
    haptic.select();
    filters.set({ sources: [s.id], category: null, q: "" });
    navigate("/", { replace: true });
  };

  return (
    <div className="screen-enter">
      <ScreenHeader title={t("sources")} />
      <MutedWords words={prefs.muted} />
      {q.isError ? (
        <ErrorView error={q.error} onRetry={() => q.refetch()} />
      ) : q.isPending ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="skeleton h-[180px] rounded-[20px]" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-2">
          {CATEGORIES.map((cat) => {
            const list = q.data.data.filter((s) => s.category === cat && s.enabled);
            if (!list.length) return null;
            return (
              <section key={cat} className="min-w-0">
                <h2 className="mb-2 px-1 text-[12px] font-semibold tracking-[0.12em] uppercase" style={{ color: `var(--c-${cat})` }}>
                  {t(cat)}
                </h2>
                <ul className="card overflow-hidden rounded-[20px]">
                  {list.map((s) => {
                    const hidden = prefs.hiddenSources.includes(s.id);
                    return (
                      <li key={s.id} className="flex items-center border-b border-line last:border-0">
                        <button
                          type="button"
                          onClick={() => open(s)}
                          className={`flex min-w-0 flex-1 items-center gap-3.5 py-3.5 pl-4 text-left transition-[background-color,opacity] hover:bg-surface-2 ${hidden ? "opacity-45" : ""}`}
                        >
                          <span
                            className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] text-[15px] font-bold"
                            style={{ color: `var(--c-${cat})`, background: `color-mix(in oklab, var(--c-${cat}) 14%, transparent)` }}
                          >
                            {s.name.replace(/^The /, "").slice(0, 1)}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-[15.5px] font-semibold">{s.name}</span>
                              <span
                                className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold tracking-[0.06em] uppercase ${s.method === "telegram" ? "bg-[#2AABEE]/15 text-[#2AABEE]" : "bg-surface-2 text-faint"}`}
                              >
                                {s.method === "telegram" ? "TG" : s.method}
                              </span>
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-muted">
                              {hidden ? (
                                <span>{t("hidden")}</span>
                              ) : (
                                <>
                                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: STATUS_COLOR[s.status] }} />
                                  <span>{t(`status_${s.status}`)}</span>
                                  <span className="text-faint">·</span>
                                  <span className="truncate">{t("updated", { t: relativeTime(s.last_success_at) })}</span>
                                </>
                              )}
                            </div>
                          </div>
                          <span className="text-[12.5px] text-faint tabular-nums">{s.article_count}</span>
                        </button>
                        <Toggle
                          on={!hidden}
                          label={hidden ? t("showSource") : t("hideSource")}
                          onChange={() => {
                            haptic.select();
                            toggleHiddenSource(s.id);
                          }}
                        />
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Toggle({ on, label, onChange }: { on: boolean; label: string; onChange: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      title={label}
      onClick={onChange}
      className="grid h-14 shrink-0 place-items-center px-4"
    >
      <span className={`relative h-[26px] w-[44px] rounded-full transition-colors ${on ? "bg-accent" : "bg-surface-2"}`}>
        <span
          className={`absolute top-[3px] left-[3px] h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? "translate-x-[18px]" : ""}`}
        />
      </span>
    </button>
  );
}

function MutedWords({ words }: { words: string[] }) {
  const [value, setValue] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (addMuted(value)) {
      haptic.select();
      setValue("");
    }
  };
  return (
    <section className="card mb-6 rounded-[20px] p-4">
      <h2 className="font-display text-[17px] font-semibold">{t("myFeed")}</h2>
      <p className="mt-1 text-[13px] leading-[1.45] text-muted">{t("myFeedHint")}</p>
      <h3 className="mt-4 text-[12px] font-semibold tracking-[0.1em] text-faint uppercase">{t("mutedTitle")}</h3>
      <form onSubmit={submit} className="mt-2 flex gap-2">
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={t("mutedPlaceholder")}
          maxLength={60}
          enterKeyHint="done"
          className="h-11 min-w-0 flex-1 rounded-[12px] border border-line bg-surface-2 px-3.5 text-[15px] outline-none placeholder:text-faint focus:border-accent"
        />
        <button
          type="submit"
          disabled={!value.trim()}
          className="press h-11 shrink-0 rounded-[12px] bg-accent px-4 text-[14.5px] font-semibold text-white disabled:opacity-40"
        >
          {t("add")}
        </button>
      </form>
      {words.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {words.map((w) => (
            <li key={w}>
              <button
                type="button"
                onClick={() => removeMuted(w)}
                className="press inline-flex h-8 items-center gap-1.5 rounded-full bg-accent-soft pr-2 pl-3 text-[13.5px] text-accent-ink"
              >
                {w}
                <CloseIcon size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-[12.5px] leading-[1.45] text-faint">{t("mutedHint")}</p>
    </section>
  );
}
