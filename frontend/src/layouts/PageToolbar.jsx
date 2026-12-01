import { createPortal } from 'react-dom';
import { usePageHeaderSlot } from './PageHeader.jsx';

/** A page's actions (and a short note: counts, status). On desktop they sit in the page header's right side; where there is no header (phones, the home page) they are an inline row at the top of the body. */
export function PageToolbar({ meta, children }) {
  const slot = usePageHeaderSlot();
  if (!meta && !children) return null;
  const note = meta && <span className="min-w-0 truncate text-xs text-muted">{meta}</span>;
  if (slot) return createPortal(<>{note}{children}</>, slot);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="min-w-0 truncate text-sm text-muted">{meta}</span>
      <div className="ml-auto flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}
