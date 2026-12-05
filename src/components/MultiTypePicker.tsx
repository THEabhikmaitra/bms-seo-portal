"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Tag } from "lucide-react";
import { type BacklinkTypeItem, getPillClass } from "@/lib/types";

interface MultiTypePickerProps {
  types: BacklinkTypeItem[];
  selectedIds: number[];
  onChange: (nextIds: number[]) => void;
  compact?: boolean;
  allowEmpty?: boolean;
  placeholder?: string;
}

export function MultiTypePicker({
  types,
  selectedIds,
  onChange,
  compact = false,
  allowEmpty = false,
  placeholder = "Types...",
}: MultiTypePickerProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const selectedTypes = types.filter((t) => selectedIds.includes(t.id));

  const toggleId = (id: number) => {
    if (selectedIds.includes(id)) {
      if (!allowEmpty && selectedIds.length === 1) return;
      onChange(selectedIds.filter((x) => x !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  return (
    <div ref={rootRef} className="relative w-full">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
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
        <ChevronDown className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
      </button>

      {open && (
        <div className="absolute left-0 top-full z-50 mt-1 max-h-60 w-52 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1 shadow-xl">
          {types.map((t) => {
            const checked = selectedIds.includes(t.id);
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => toggleId(t.id)}
                className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-xs hover:bg-slate-50 ${
                  checked ? "bg-slate-50" : ""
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
          })}
        </div>
      )}
    </div>
  );
}
