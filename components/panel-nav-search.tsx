"use client";

import { forwardRef, useImperativeHandle, useMemo, useRef, useState } from "react";
import { searchItems } from "@/lib/panel-nav-search";
import { useT } from "@/lib/i18n/client";

export type NavSearchItem = {
  key: string;
  label: string;
  group: string;
  keywords?: readonly string[];
  icon: (props: { className?: string }) => React.ReactNode;
};

export type NavSearchHandle = { focus: () => void };

/**
 * The search field at the top of the panel menu, and its results.
 *
 * Scoring lives in lib/panel-nav-search.ts (tested there); this is only the
 * keyboard and the list. The first result is always the selected one, so
 * "type, Enter" is the whole interaction — arrows only for when the first
 * guess is wrong.
 */
export const PanelNavSearch = forwardRef<
  NavSearchHandle,
  {
    items: readonly NavSearchItem[];
    onSelect: (item: NavSearchItem) => void;
    /** Esc on an empty field, or after clearing — lets a popover close itself. */
    onDismiss?: () => void;
    onQueryChange?: (query: string) => void;
    autoFocus?: boolean;
  }
>(function PanelNavSearch({ items, onSelect, onDismiss, onQueryChange, autoFocus }, ref) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => ({ focus: () => inputRef.current?.focus() }), []);

  const results = useMemo(() => (query.trim() ? searchItems(query, items) : []), [query, items]);
  const listId = "panel-nav-search-results";

  const update = (q: string) => {
    setQuery(q);
    setActive(0);
    onQueryChange?.(q);
  };
  const choose = (item: NavSearchItem | undefined) => {
    if (!item) return;
    update("");
    inputRef.current?.blur();
    onSelect(item);
  };

  return (
    <div>
      <label className="relative block">
        <span className="sr-only">{t("panel.navSearchLabel")}</span>
        <svg
          className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
          aria-hidden
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M10.5 18a7.5 7.5 0 110-15 7.5 7.5 0 010 15z" />
        </svg>
        <input
          ref={inputRef}
          type="search"
          value={query}
          autoFocus={autoFocus}
          onChange={(e) => update(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((i) => Math.min(i + 1, Math.max(results.length - 1, 0)));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((i) => Math.max(i - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              choose(results[active]);
            } else if (e.key === "Escape") {
              e.preventDefault();
              if (query) update("");
              else {
                inputRef.current?.blur();
                onDismiss?.();
              }
            }
          }}
          placeholder={t("panel.navSearch")}
          role="combobox"
          aria-expanded={results.length > 0}
          aria-controls={listId}
          aria-activedescendant={results[active] ? `${listId}-${results[active].key}` : undefined}
          autoComplete="off"
          spellCheck={false}
          className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] py-1.5 pl-8 pr-12 text-sm text-foreground placeholder:text-[var(--muted)] focus:border-[var(--primary)] focus:outline-none [&::-webkit-search-cancel-button]:hidden"
        />
        {/* The shortcut, where people look for it. Hidden on touch, where there is no keyboard to press it on. */}
        <kbd className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 rounded border border-[var(--border)] px-1.5 text-[0.625rem] font-medium text-[var(--muted)] md:block">
          ⌘K
        </kbd>
      </label>

      {query.trim() && (
        <div className="mt-2">
          {results.length === 0 ? (
            <p className="px-2 py-3 text-xs text-[var(--muted)]">{t("panel.navSearchEmpty", { query: query.trim() })}</p>
          ) : (
            <ul id={listId} role="listbox" aria-label={t("panel.navSearchLabel")} className="flex flex-col gap-0.5">
              {results.map((item, i) => {
                const Icon = item.icon;
                return (
                  <li
                    key={item.key}
                    id={`${listId}-${item.key}`}
                    role="option"
                    aria-selected={i === active}
                    // mousedown, not click: the input's blur would otherwise win the race.
                    onMouseDown={(e) => {
                      e.preventDefault();
                      choose(item);
                    }}
                    onMouseEnter={() => setActive(i)}
                    className={`flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm ${
                      i === active ? "bg-[var(--accent-subtle)] text-[var(--primary)]" : "text-foreground"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                    <span className="ml-auto shrink-0 text-[0.6875rem] text-[var(--muted)]">{item.group}</span>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-2 hidden px-2 text-[0.625rem] text-[var(--muted)] md:block">{t("panel.navSearchHint")}</p>
        </div>
      )}
    </div>
  );
});
