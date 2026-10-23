"use client";

import { Fragment, useId, useMemo, useRef, useState } from "react";
import { useI18n } from "./i18n-client";

export type SearchOption = { value: string; label: string; group?: string; /** extra words to match, e.g. both team names */ keywords?: string };

/** Lower-case and fold Arabic letter variants and diacritics so "احمد" finds "أحمد". */
function fold(s: string) {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[ً-ٰٟ̀-ͯ]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي");
}

/**
 * Searchable dropdown that submits like a <select name>: type to filter, arrows + Enter to pick, Escape to close.
 * The chosen value travels in a hidden input, so it works inside a plain GET form.
 */
export function SearchSelect({ name, label, options, defaultValue, placeholder }: {
  name: string; label: string; options: SearchOption[]; defaultValue?: string; placeholder: string;
}) {
  const { t } = useI18n();
  const id = useId();
  const [value, setValue] = useState(defaultValue ?? "");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.value === value);

  const matches = useMemo(() => {
    const words = fold(query).split(/\s+/).filter(Boolean);
    if (!words.length) return options;
    return options.filter((o) => {
      const hay = fold(`${o.label} ${o.group ?? ""} ${o.keywords ?? ""}`);
      return words.every((w) => hay.includes(w));
    });
  }, [options, query]);

  const choose = (o: SearchOption) => {
    setValue(o.value);
    setQuery("");
    setOpen(false);
  };
  const move = (to: number) => {
    const i = Math.max(0, Math.min(matches.length - 1, to));
    setActive(i);
    listRef.current?.querySelector(`[data-i="${i}"]`)?.scrollIntoView({ block: "nearest" });
  };

  return (
    <div className="relative">
      <input type="hidden" name={name} value={value} />
      <input
        type="text"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open && matches[active] ? `${id}-${active}` : undefined}
        aria-autocomplete="list"
        autoComplete="off"
        className="input pe-8"
        placeholder={selected?.label ?? placeholder}
        value={open ? query : (selected?.label ?? "")}
        onFocus={(e) => { setOpen(true); setQuery(""); setActive(0); e.currentTarget.select(); }}
        onBlur={() => setOpen(false)}
        onChange={(e) => { setQuery(e.target.value); setOpen(true); setActive(0); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); if (!open) setOpen(true); else move(active + 1); }
          else if (e.key === "ArrowUp") { e.preventDefault(); move(active - 1); }
          else if (e.key === "Enter" && open) { e.preventDefault(); if (matches[active]) choose(matches[active]); }
          else if (e.key === "Escape") { setOpen(false); setQuery(""); }
        }}
      />
      <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-muted">
        <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2.4" />
        <path d="M16.5 16.5L21 21" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
      {open && (
        <div ref={listRef} id={`${id}-list`} role="listbox"
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-lg border border-line/50 bg-panel-solid py-1 shadow-[0_12px_30px_rgba(0,0,0,0.6)]">
          {matches.length === 0 && <div role="presentation" className="px-3 py-2 text-sm text-muted">{t("cmp.noMatch")}</div>}
          {matches.map((o, i) => (
            <Fragment key={o.value}>
              {o.group && o.group !== matches[i - 1]?.group && (
                <div role="presentation" className="px-3 pb-0.5 pt-2 text-[10px] font-bold uppercase tracking-widest text-neon/80">{o.group}</div>
              )}
              <div
                id={`${id}-${i}`}
                data-i={i}
                role="option"
                aria-selected={o.value === value}
                // mousedown, not click: picking must happen before the input's blur closes the list
                onMouseDown={(e) => { e.preventDefault(); choose(o); }}
                onMouseEnter={() => setActive(i)}
                className={`cursor-pointer truncate px-3 py-2 text-sm ${i === active ? "bg-neon/15 text-neon" : ""} ${o.value === value ? "font-semibold" : ""}`}
              >
                <bdi>{o.label}</bdi>
              </div>
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
