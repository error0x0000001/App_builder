import { Dialog } from '../../../components/ui/Dialog.jsx';
import { Icon } from '../../../components/ui/Icon.jsx';
import { Button } from '../../../components/ui/Button.jsx';

/** Small centred modal (NocoBase opens block settings this way): title row, scrolling body, optional footer. */
export function Modal({ open = true, onClose, icon, title, description, footer, className = 'max-w-xl', children }) {
  return (
    <Dialog open={open} onClose={onClose} label={title} className={className}>
      <div className="flex items-start gap-3 px-5 pb-2 pt-5">
        {icon && <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-link"><Icon name={icon} className="size-5" /></span>}
        <div className="min-w-0 flex-1"><h2 className="text-base font-semibold text-ink">{title}</h2>{description && <p className="text-sm text-muted">{description}</p>}</div>
        <Button size="icon" variant="ghost" aria-label="Close" onClick={onClose}><Icon name="x" className="size-4" /></Button>
      </div>
      <div className="max-h-[60vh] overflow-y-auto px-5 py-3">{children}</div>
      {footer && <div className="px-5 pb-5 pt-3">{footer}</div>}
    </Dialog>
  );
}
