import { useEffect, useRef } from 'react';
import type { Plan } from '../types';
import { LoadingSheet } from './LoadingSheet';

export interface PrintJob {
  routeIds: string[];
  nonce: number;
}

interface PrintSheetsProps {
  plan: Plan | null;
  job: PrintJob | null;
  /** Sheets to print if the user prints directly from the browser (Ctrl/Cmd+P). */
  fallbackRouteIds: string[];
  onDone: () => void;
}

/**
 * Print-only sheet stack. Hidden on screen; visible under `@media print`.
 * A print job is started by setting `job`; after the browser's print dialog closes (`afterprint`)
 * the job is cleared.
 */
export function PrintSheets({ plan, job, fallbackRouteIds, onDone }: PrintSheetsProps) {
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    if (!job) return;
    let cancelled = false;
    const run = async () => {
      try {
        const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
        if (fonts?.ready) await fonts.ready;
      } catch {
        /* ignore */
      }
      if (cancelled) return;
      window.setTimeout(() => {
        if (!cancelled) window.print();
      }, 120);
    };
    void run();
    const onAfter = () => doneRef.current();
    window.addEventListener('afterprint', onAfter);
    return () => {
      cancelled = true;
      window.removeEventListener('afterprint', onAfter);
    };
  }, [job]);

  const ids = job ? job.routeIds : fallbackRouteIds;
  const routes = plan ? plan.routes.filter((r) => ids.includes(r.id)) : [];

  return (
    <div className="print-root" aria-hidden="true">
      {plan &&
        routes.map((r) => {
          // Shrink busy sheets just enough so one vehicle normally prints on one A4 landscape page.
          const n = r.orderCount;
          const zoom = n <= 6 ? 1 : n <= 8 ? 0.9 : n <= 10 ? 0.82 : n <= 12 ? 0.76 : n <= 15 ? 0.66 : 0.56;
          const style = zoom === 1 ? undefined : { zoom };
          return (
            <div className="print-page" key={r.id} style={style} data-zoom={zoom}>
              <LoadingSheet plan={plan} route={r} />
            </div>
          );
        })}
    </div>
  );
}
