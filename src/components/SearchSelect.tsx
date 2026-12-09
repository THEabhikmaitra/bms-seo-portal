"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Globe, Search } from "lucide-react";
import { shouldAutoFocusInput } from "@/lib/clipboard";

export interface SearchSelectOption {
  value: string;
  label: string;
  subLabel?: string;
  iconUrl?: string | null;
  keywords?: string;
}

interface SearchSelectProps {
  options: SearchSelectOption[];
  value: string;
  onChange: (nextValue: string) => void;
  onSelectDone?: () => void;
  placeholder?: string;
  searchPlaceholder?: string;
  leadingIcon?: React.ReactNode;
  compact?: boolean;
  ariaLabel?: string;
  title?: string;
  dropdownWidthClass?: string;
  wrapSubLabel?: boolean;
  buttonRef?: React.RefObject<HTMLButtonElement | null>;
}

export function SearchSelect({
  options,
  value,
  onChange,
  onSelectDone,
  placeholder = "Select...",
  searchPlaceholder = "Search...",
  leadingIcon,
  compact = false,
  ariaLabel,
  title,
  dropdownWidthClass = "min-w-[240px] w-full max-w-[360px]",
  wrapSubLabel = false,
  buttonRef,
}: SearchSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const [failedIcons, setFailedIcons] = useState<Set<string>>(() => new Set());

  function markIconFailed(url: string) {
    setFailedIcons((prev) => {
      if (prev.has(url)) return prev;
      const next = new Set(prev);
      next.add(url);
      return next;
    });
  }

  const rootRef = useRef<HTMLDivElement>(null);
  const internalBtnRef = useRef<HTMLButtonElement>(null);
  const triggerRef = buttonRef || internalBtnRef;
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const selected = useMemo(
    () => options.find((o) => o.value === value) || null,
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.subLabel && o.subLabel.toLowerCase().includes(q)) ||
        (o.keywords && o.keywords.toLowerCase().includes(q))
    );
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const idx = Math.max(
      0,
      filtered.findIndex((o) => o.value === value)
    );
    setActiveIdx(idx);
    if (!shouldAutoFocusInput()) return;
    const id = requestAnimationFrame(() => searchRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setActiveIdx((prev) =>
      filtered.length === 0 ? 0 : Math.min(prev, filtered.length - 1)
    );
  }, [filtered.length]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLElement>(
      `[data-idx="${activeIdx}"]`
    );
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [activeIdx, open]);

  function commitSelection(opt: SearchSelectOption, moveNext = true) {
    onChange(opt.value);
    setOpen(false);
    setQuery("");
    if (moveNext && onSelectDone) {
      onSelectDone();
    } else if (shouldAutoFocusInput()) {
      triggerRef.current?.focus();
    }
  }

  function handleTriggerKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (
      e.key === "Enter" ||
      e.key === " " ||
      e.key === "ArrowDown" ||
      e.key === "ArrowUp"
    ) {
      e.preventDefault();
      setQuery("");
      setOpen(true);
      return;
    }
    if (
      e.key.length === 1 &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey
    ) {
      e.preventDefault();
      setQuery(e.key);
      setOpen(true);
    }
  }

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) =>
        filtered.length === 0 ? 0 : (i + 1) % filtered.length
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) =>
        filtered.length === 0
          ? 0
          : (i - 1 + filtered.length) % filtered.length
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      const chosen = filtered[activeIdx] || filtered[0];
      if (chosen) commitSelection(chosen, true);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      setQuery("");
      if (shouldAutoFocusInput()) triggerRef.current?.focus();
    } else if (e.key === "Tab") {
      setOpen(false);
      setQuery("");
    }
  }

  return (
    <div ref={rootRef} className="relative w-full">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          setQuery("");
          setOpen((v) => !v);
        }}
        onKeyDown={handleTriggerKeyDown}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        title={
          selected
            ? `${selected.label}${selected.subLabel ? ` (${selected.subLabel})` : ""}`
            : title || placeholder
        }
        className={`flex w-full items-center justify-between gap-1 rounded-md border border-slate-300 bg-white px-2 text-left text-xs text-slate-900 hover:border-slate-400 focus:border-blue-600 focus:outline-none ${
          compact ? "h-7" : "h-8"
        }`}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          {selected?.iconUrl && !failedIcons.has(selected.iconUrl) ? (
            <img
              src={selected.iconUrl}
              alt=""
              width={14}
              height={14}
              onError={() => markIconFailed(selected.iconUrl!)}
              className="h-3.5 w-3.5 shrink-0 rounded-xs object-contain"
            />
          ) : (
            leadingIcon && <span className="shrink-0">{leadingIcon}</span>
          )}
          <span
            className={`truncate ${
              selected ? "font-medium text-slate-900" : "text-slate-400"
            }`}
          >
            {selected ? selected.label : placeholder}
          </span>
        </span>
      </button>

      {open && (
        <div
          className={`absolute left-0 top-full z-50 mt-1 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl ${dropdownWidthClass}`}
        >
          <div className="border-b border-slate-100 p-1.5">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIdx(0);
                }}
                onKeyDown={handleSearchKeyDown}
                placeholder={searchPlaceholder}
                className="h-7 w-full rounded border border-slate-200 bg-slate-50 pl-6 pr-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div
            ref={listRef}
            role="listbox"
            className="max-h-60 overflow-y-auto p-1"
          >
            {filtered.length === 0 ? (
              <div className="px-2 py-3 text-center text-[11px] text-slate-400">
                No matches
              </div>
            ) : (
              filtered.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isActive = idx === activeIdx;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    data-idx={idx}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => commitSelection(opt, true)}
                    className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs ${
                      isActive
                        ? "bg-blue-50 text-blue-900"
                        : isSelected
                        ? "bg-slate-50 text-slate-900"
                        : "text-slate-800 hover:bg-slate-50"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      {opt.iconUrl && !failedIcons.has(opt.iconUrl) ? (
                        <img
                          src={opt.iconUrl}
                          alt=""
                          width={14}
                          height={14}
                          onError={() => markIconFailed(opt.iconUrl!)}
                          className="h-3.5 w-3.5 shrink-0 rounded-xs object-contain"
                        />
                      ) : opt.iconUrl ? (
                        <Globe
                          className="h-3.5 w-3.5 shrink-0 text-slate-400"
                          aria-hidden="true"
                        />
                      ) : null}
                      <span className="min-w-0">
                        <span
                          className={`block font-medium ${
                            wrapSubLabel ? "break-words whitespace-normal" : "truncate"
                          }`}
                        >
                          {opt.label}
                        </span>
                        {opt.subLabel && (
                          <span
                            className={`block text-[10px] text-slate-400 ${
                              wrapSubLabel
                                ? "break-all whitespace-normal leading-snug"
                                : "truncate"
                            }`}
                          >
                            {opt.subLabel}
                          </span>
                        )}
                      </span>
                    </span>
                    {isSelected && (
                      <Check
                        className="h-3.5 w-3.5 shrink-0 text-blue-700"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
