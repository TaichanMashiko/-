import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { PdfPageViewer } from './PdfPageViewer';

interface ViewOnlyPdfModalProps {
  title: string;
  url: string;
  initialPage?: number;
  onClose: () => void;
}

export function ViewOnlyPdfModal({
  title,
  url,
  initialPage = 1,
  onClose,
}: ViewOnlyPdfModalProps) {
  const [page, setPage] = useState(initialPage);
  const [pageCount, setPageCount] = useState(1);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') setPage((p) => Math.min(pageCount, p + 1));
      else if (e.key === 'ArrowLeft') setPage((p) => Math.max(1, p - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, pageCount]);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-xs flex flex-col p-3 sm:p-5 select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="max-w-5xl w-full mx-auto flex items-center justify-between gap-3 pb-2.5 text-white">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs sm:text-sm font-bold truncate">{title}</span>
          <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono-tabular shrink-0">
            閲覧専用
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
            aria-label="前のページ"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-mono-tabular font-bold px-1">
            p.{page} / {pageCount}
          </span>
          <button
            type="button"
            disabled={page >= pageCount}
            onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
            aria-label="次のページ"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-bold cursor-pointer ml-2"
          >
            <X className="w-4 h-4" />
            <span>閉じる</span>
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 max-w-5xl w-full mx-auto flex flex-col">
        <PdfPageViewer
          url={url}
          page={page}
          onPageCountLoaded={setPageCount}
          fitToContainer
          darkBackdrop
        />
      </div>
    </div>
  );
}
