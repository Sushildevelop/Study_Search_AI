"use client";

import { useEffect, useState } from "react";
import { mistakesApi } from "./api";

// Page images never change for a check, so they are kept for the session instead of being re-downloaded.
const cache = new Map<string, string>();

/** Data URLs of a check's pages, in order; `null` while a page is still loading. */
export function usePageImages(checkId: string, pageCount: number): (string | null)[] {
  const [images, setImages] = useState<(string | null)[]>(() =>
    Array.from({ length: pageCount }, (_, index) => cache.get(`${checkId}:${index + 1}`) ?? null),
  );

  useEffect(() => {
    let cancelled = false;
    setImages(Array.from({ length: pageCount }, (_, index) => cache.get(`${checkId}:${index + 1}`) ?? null));
    for (let page = 1; page <= pageCount; page += 1) {
      const key = `${checkId}:${page}`;
      if (cache.has(key)) continue;
      mistakesApi.page(checkId, page).then(
        ({ data_url }) => {
          cache.set(key, data_url);
          if (!cancelled) setImages((current) => current.map((value, index) => (index === page - 1 ? data_url : value)));
        },
        () => undefined,
      );
    }
    return () => {
      cancelled = true;
    };
  }, [checkId, pageCount]);

  return images;
}
