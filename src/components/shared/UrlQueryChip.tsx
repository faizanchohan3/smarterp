import { useSearchParams } from "react-router-dom";
import { Search, X } from "lucide-react";

/** The `?q=` text a page was opened with (e.g. from Dashboard search), lower-cased. */
export function useUrlQuery(): [string, () => void] {
  const [params, setParams] = useSearchParams();
  const q = (params.get("q") || "").trim();
  const clear = () => {
    const next = new URLSearchParams(params);
    next.delete("q");
    setParams(next, { replace: true });
  };
  return [q, clear];
}

/** Shows which search the list is filtered by, with a button to show everything again. */
const UrlQueryChip = ({ q, onClear, count }: { q: string; onClear: () => void; count: number }) => {
  if (!q) return null;
  return (
    <div className="print:hidden flex items-center gap-2 rounded-lg border border-bullion/40 bg-bullion-pale/40 px-3 py-2 text-sm">
      <Search className="w-4 h-4 text-bullion shrink-0" />
      <span className="min-w-0 truncate">
        "<strong>{q}</strong>" ke results: {count}
      </span>
      <button type="button" onClick={onClear} className="ml-auto inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
        <X className="w-4 h-4" /> Sab dikhayein
      </button>
    </div>
  );
};

export default UrlQueryChip;
