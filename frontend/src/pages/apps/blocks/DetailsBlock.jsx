import { Spinner } from '../../../components/ui/Spinner.jsx';
import { Cell } from '../cells.jsx';
import { useBlockData } from '../useApps.js';
import { BlockFrame, SampleNote } from './BlockFrame.jsx';

export default function DetailsBlock({ block, onSettings }) {
  const data = useBlockData(block.id, {});
  if (!block.object) return <BlockFrame block={block} onSettings={onSettings}><p className="text-sm text-muted">Choose an object in the settings.</p></BlockFrame>;
  return (
    <BlockFrame block={block} onSettings={onSettings}>
      {data.isPending ? <div className="grid place-items-center py-6"><Spinner /></div> : (
        <dl className={`grid gap-x-8 gap-y-3 ${block.settings.columns === 3 ? 'sm:grid-cols-3' : block.settings.columns === 1 ? '' : 'sm:grid-cols-2'}`}>
          {data.data.fields.filter((f) => !block.settings.hideEmpty || (f.value !== null && f.value !== '' && f.value !== undefined)).map((f) => <div key={f.key} className={block.settings.layout === 'vertical' ? 'min-w-0' : 'flex min-w-0 items-baseline gap-3'}><dt className={block.settings.layout === 'vertical' ? 'text-xs font-medium text-muted' : 'w-1/3 shrink-0 text-sm text-muted'}>{f.label}</dt><dd className="mt-0.5 min-w-0 flex-1 break-words text-sm text-ink"><Cell type={f.type} value={f.value} /></dd></div>)}
        </dl>
      )}
      <SampleNote sample={data.data?.sample} />
    </BlockFrame>
  );
}
