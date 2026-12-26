"use client";

import { useEffect, useRef, useState } from "react";
import { LocateFixed, MapPin, Search } from "lucide-react";
import type { Place } from "@/lib/providers/nominatim";

export function PlaceSearchInput({
  label,
  placeholder = "Search a place, station, or address",
  value,
  onSelect,
  allowGps = false,
}: {
  label: string;
  placeholder?: string;
  value: Place | null;
  onSelect: (place: Place) => void;
  allowGps?: boolean;
}) {
  const [query, setQuery] = useState(value?.label ?? "");
  const [results, setResults] = useState<Place[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const skipNextFetch = useRef(false);

  useEffect(() => {
    if (skipNextFetch.current) {
      skipNextFetch.current = false;
      return;
    }
    const trimmed = query.trim();
    if (trimmed.length < 3) {
      return;
    }
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/geocode?q=${encodeURIComponent(trimmed)}`);
        const data = await res.json();
        if (!res.ok) {
          setError(data.error ?? "Location search unavailable.");
          setResults([]);
        } else {
          setResults(data.results ?? []);
          setOpen(true);
        }
      } catch {
        setError("Network error while searching places.");
      } finally {
        setLoading(false);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [query]);

  function useCurrentGps() {
    if (!navigator.geolocation) {
      setError("Browser geolocation is not supported.");
      return;
    }
    setLoading(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const res = await fetch(
            `/api/reverse-geocode?lat=${pos.coords.latitude}&lon=${pos.coords.longitude}`,
          );
          const data = await res.json();
          const place: Place = data.place ?? {
            label: `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`,
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            provider: "Browser GPS",
          };
          skipNextFetch.current = true;
          setQuery(place.label);
          setOpen(false);
          onSelect(place);
        } catch {
          setError("Could not resolve GPS coordinates.");
        } finally {
          setLoading(false);
        }
      },
      (geoErr) => {
        setLoading(false);
        setError(`GPS permission denied or unavailable: ${geoErr.message}`);
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  return (
    <div className="relative">
      <div className="mb-1.5 flex items-center justify-between">
        <label className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-emerald-200/80">
          {label}
        </label>
        {allowGps && (
          <button
            type="button"
            onClick={useCurrentGps}
            className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 dark:text-emerald-400"
          >
            <LocateFixed className="h-3.5 w-3.5" />
            Use GPS
          </button>
        )}
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => {
            const val = e.target.value;
            setQuery(val);
            if (val.trim().length < 3) {
              setResults([]);
              setOpen(false);
            } else {
              setOpen(true);
            }
          }}
          onFocus={() => results.length > 0 && setOpen(true)}
          placeholder={placeholder}
          className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 dark:border-emerald-800/60 dark:bg-[#0d1815] dark:text-emerald-50"
        />
        {loading && (
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-emerald-700 dark:text-emerald-400">
            Searching...
          </span>
        )}
      </div>

      {error && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{error}</p>}

      {open && results.length > 0 && (
        <ul className="absolute z-30 mt-1 max-h-60 w-full overflow-auto rounded-xl border border-slate-200 bg-white shadow-lg dark:border-emerald-800 dark:bg-[#111c19]">
          {results.map((place, idx) => (
            <li key={`${place.latitude}:${place.longitude}:${idx}`}>
              <button
                type="button"
                onClick={() => {
                  skipNextFetch.current = true;
                  setQuery(place.label);
                  setOpen(false);
                  onSelect(place);
                }}
                className="flex w-full items-start gap-2 border-b border-slate-100 px-3 py-2.5 text-left text-xs hover:bg-emerald-50 dark:border-emerald-900/40 dark:hover:bg-emerald-950/60"
              >
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                <div>
                  <p className="font-medium text-slate-900 dark:text-emerald-50">{place.label}</p>
                  <p className="text-[11px] text-slate-500 dark:text-emerald-300/60">
                    {place.provider} · {place.latitude.toFixed(4)}, {place.longitude.toFixed(4)}
                  </p>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
