import { useRef, useState } from 'react';
import { DataTable } from '../../../components/ui/DataTable.jsx';
import { PaginationBar } from '../../../components/ui/PaginationBar.jsx';
import { SearchInput } from '../../../components/ui/SearchInput.jsx';
import { useDebouncedValue } from '../../../hooks/useDebouncedValue.js';
import { ActionBar } from '../ActionBar.jsx';
import { Cell } from '../cells.jsx';
import { useBlockData } from '../useApps.js';
import { BlockFrame, SampleNote } from './BlockFrame.jsx';

/** Rows come from the server already sorted, searched and paged; this only draws them. */
export default function TableBlock({ block, onSettings }) {
  const s = block.settings;
  const [q, setQ] = useState(''); const [page, setPage] = useState(1); const [sort, setSort] = useState(null);
  const [cursors, setCursors] = useState([null]); const known = useRef(0); // keyset paging: the cursor that opens each page (newest-first order); a chosen sort pages by offset
  const dq = useDebouncedValue(q);
  const data = useBlockData(block.id, { ...(sort ? { page } : { cursor: cursors[page - 1] ?? undefined }), pageSize: s.pageSize, q: dq || undefined, sort: sort?.key, dir: sort?.dir });
  const reset = () => { setPage(1); setCursors([null]); known.current = 0; };
  const rows = data.data?.rows ?? [];
  const from = (page - 1) * s.pageSize + 1;
  if (data.data && data.data.total !== undefined) known.current = data.data.total ?? data.data.totalAtLeast ?? 0; const total = known.current; const capped = data.data?.total === null || (data.data?.total === undefined && known.current >= 100000);
  const columns = [
    ...(s.rowNumbers ? [{ key: '#', label: '#', width: 64, render: (r) => from + rows.indexOf(r) }] : []),
    ...(data.data?.columns ?? []).map((c) => ({ key: c.key, label: c.label, sortable: true, width: c.width ?? 180, render: (r) => <Cell type={c.type} value={r.cells[c.key]} /> })),
    ...(block.actions.row.length ? [{ key: '__actions', label: '', width: Math.max(120, block.actions.row.length * 84), align: 'right', render: (r) => <ActionBar blockId={block.id} recordId={r.id} actions={block.actions.row} className="flex justify-end gap-1" /> }] : []),
  ];
  if (!block.object) return <BlockFrame block={block} onSettings={onSettings}><p className="text-sm text-muted">Choose an object for this table in its settings.</p></BlockFrame>;
  return (
    <BlockFrame block={block} onSettings={onSettings} titleSuffix={block.relatedField && data.data ? `(${total})` : null} toolbar={<SearchInput className="w-48" label="Search" placeholder="Search" value={q} onChange={(e) => { setQ(e.target.value); reset(); }} onClear={() => setQ('')} />}>
      <DataTable rows={rows} columns={columns} loading={data.isPending} density={s.density} striped={s.striped} empty="No records match." sort={sort ?? undefined}
        onSort={(key) => { setSort((cur) => (cur?.key === key ? (cur.dir === 'asc' ? { key, dir: 'desc' } : null) : { key, dir: 'asc' })); reset(); }}
        footer={<PaginationBar from={from} to={from + rows.length - 1} total={total} capped={capped} hasPrev={page > 1} hasNext={data.data?.hasNext ?? from + rows.length - 1 < total} busy={data.isFetching} onPrev={() => setPage((p) => p - 1)} onNext={() => { if (!sort && data.data?.nextCursor) setCursors((c) => { const n = [...c]; n[page] = data.data.nextCursor; return n; }); setPage((p) => p + 1); }} />} />
      <SampleNote sample={data.data?.sample} />
    </BlockFrame>
  );
}
