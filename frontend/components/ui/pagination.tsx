import { ChevronLeft, ChevronRight } from "lucide-react";

type PaginationProps = {
  page: number;
  pageSize: number;
  /** Total item count from the API; `null` while the first page is loading. */
  total: number | null;
  /** Singular noun for the count, e.g. "user" → "12 users". */
  noun: string;
  disabled?: boolean;
  onPageChange: (page: number) => void;
};

export function Pagination({ page, pageSize, total, noun, disabled = false, onPageChange }: PaginationProps) {
  const totalPages = total === null ? 1 : Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="flex items-center justify-between border-t border-white/6 px-5 py-4 text-xs text-slate-500">
      <span>{total === null ? "—" : `${total} ${noun}${total === 1 ? "" : "s"}`}</span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={disabled || page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="grid h-8 w-8 place-items-center rounded-lg border border-white/8 disabled:opacity-40"
          aria-label="Previous page"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span>
          Page {page} of {totalPages}
        </span>
        <button
          type="button"
          disabled={disabled || page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="grid h-8 w-8 place-items-center rounded-lg border border-white/8 disabled:opacity-40"
          aria-label="Next page"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
