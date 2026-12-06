"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Search, Tag } from "lucide-react";
import { shouldAutoFocusInput } from "@/lib/clipboard";
import { type BacklinkTypeItem, getPillClass } from "@/lib/types";

interface MultiTypePickerProps {
  types: BacklinkTypeItem[];
  selectedIds: number[];
  onChange: (nextIds: number[]) => void;
  compact?: boolean;
  allowEmpty?: boolean;
  placeholder?: string;
  buttonRef?: React.RefObject<HTMLButtonElement | null>;
  onDone?: () => void;
}

export function MultiTypePicker({
  types,
  selectedIds,
  onChange,
  compact = false,
  allowEmpty = false,
  placeholder = "Types...",
  buttonRef,
  onDone,
}: MultiTypePickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);

  const rootRef = useRef<HTMLDivElement>(null);
  const internalBtnRef = useRef<HTMLButtonElement>(null);
  const triggerRef = buttonRef || internalBtnRef;
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const filteredTypes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return types;
    return types.filter((t) => t.name.toLowerCase().includes(q));
  }, [types, query]);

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
    setActiveIdx(0);
    if (!shouldAutoFocusInput()) return;
    const id = requestAnimationFrame(() => searchRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  useEffect(() => {
    setActiveIdx((prev) =>
      filteredTypes.length === 0 ? 0 : Math.min(prev, filteredTypes.length - 1)
    );
  }, [filteredTypes.length]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLElement>(
      `[data-idx="${activeIdx}"]`
    );
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [activeIdx, open]);

  const selectedTypes = types.filter((t) => selectedIds.includes(t.id));

  const toggleId = (id: number) => {
    if (selectedIds.includes(id)) {
      if (!allowEmpty && selectedIds.length === 1) return;
      onChange(selectedIds.filter((x) => x !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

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
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      setQuery(e.key);
      setOpen(true);
    }
  }

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) =>
        filteredTypes.length === 0 ? 0 : (i + 1) % filteredTypes.length
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) =>
        filteredTypes.length === 0
          ? 0
          : (i - 1 + filteredTypes.length) % filteredTypes.length
      );
    } else if (e.key === " ") {
      // Allow typing space if searching multi-word; toggle if query empty or Ctrl+Enter/Enter
      if (!query) {
        e.preventDefault();
        const t = filteredTypes[activeIdx];
        if (t) toggleId(t.id);
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      const t = filteredTypes[activeIdx];
      if (t) {
        toggleId(t.id);
      }
      if (e.ctrlKey || e.shiftKey) {
        setOpen(false);
        setQuery("");
        onDone?.();
      }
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
        aria-expanded={open}
        title={
          selectedTypes.length > 0
            ? selectedTypes.map((t) => t.name).join(", ")
            : placeholder
        }
        className={`flex w-full items-center justify-between gap-1 rounded-md border border-slate-300 bg-white px-2 text-left text-xs text-slate-900 hover:border-slate-400 focus:border-blue-600 focus:outline-none ${
          compact ? "h-7" : "h-8"
        }`}
      >
        <span className="flex min-w-0 items-center gap-1">
          <Tag className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
          {selectedTypes.length === 0 ? (
            <span className="truncate text-slate-400">{placeholder}</span>
          ) : selectedTypes.length === 1 ? (
            <span className="truncate font-medium">{selectedTypes[0].name}</span>
          ) : (
            <span className="truncate font-medium">
              {selectedTypes[0].name}{" "}
              <span className="rounded bg-slate-100 px-1 text-[10px] font-bold text-slate-700">
                +{selectedTypes.length - 1}
              </span>
            </span>
          )}
        </span>
      </button>

      {open && (
        <div className="absolute left-0 top-full z-50 mt-1 w-56 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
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
                placeholder="Search types... (Enter toggle)"
                className="h-7 w-full rounded border border-slate-200 bg-slate-50 pl-6 pr-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div
            ref={listRef}
            className="max-h-56 overflow-y-auto p-1"
          >
            {filteredTypes.length === 0 ? (
              <div className="px-2 py-2 text-center text-[11px] text-slate-400">
                No types match
              </div>
            ) : (
              filteredTypes.map((t, idx) => {
                const checked = selectedIds.includes(t.id);
                const active = idx === activeIdx;
                return (
                  <button
                    key={t.id}
                    type="button"
                    data-idx={idx}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => toggleId(t.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-xs ${
                      active
                        ? "bg-blue-50"
                        : checked
                        ? "bg-slate-50"
                        : "hover:bg-slate-50"
                    }`}
                  >
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getPillClass(
                        t.color
                      )}`}
                    >
                      {t.name}
                    </span>
                    {checked && (
                      <Check className="h-3.5 w-3.5 text-slate-800" aria-hidden="true" />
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
