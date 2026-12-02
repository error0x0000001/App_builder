import { useMemo, useRef, useState } from 'react';
import { usePageHeader } from '../../../layouts/PageHeader.jsx';
import { DataTable } from '../../../components/ui/DataTable.jsx';
import { PaginationBar } from '../../../components/ui/PaginationBar.jsx';
import { SearchInput } from '../../../components/ui/SearchInput.jsx';
import { useDebouncedValue } from '../../../hooks/useDebouncedValue.js';
import { ActionBar } from '../ActionBar.jsx';
import { GroupList } from '../search/GroupedTable.jsx';
import { leaf, searchTree } from '../search/model.js';
import { TableSearch } from '../search/TableSearch.jsx';
import { Cell } from '../cells.jsx';
import { useBlockData } from '../useApps.js';
import { BlockFrame, SampleNote } from './BlockFrame.jsx';

/** Rows come from the server already sorted, searched and paged; this only draws them. */
export default function TableBlock({ block, onSettings }) {
  const s = block.settings;
  const [q, setQ] = useState(''); const [page, setPage] = useState(1); const [sort, setSort] = useState(null);
  const [facets, setFacetsState] = useState([]); const [groupBy, setGroupByState] = useState([]);
  const [cursors, setCursors] = useState([null]); const known = useRef(0); // keyset paging: the cursor that opens each page (newest-first order); a chosen sort pages by offset
  const dq = useDebouncedValue(q);
  const tree = useMemo(() => searchTree(facets), [facets]);
  const levels = groupBy.map((g) => (g.grain ? `${g.key}:${g.grain}` : g.key));
  const data = useBlockData(block.id, { page, cursor: cursors[page - 1] ?? undefined, pageSize: s.pageSize, q: dq || undefined, sort: sort?.key, dir: sort?.dir, filter: tree ? JSON.stringify(tree) : undefined, groupBy: levels[0] });
  const reset = () => { setPage(1); setCursors([null]); known.current = 0; };
  const setFacets = (fn) => { setFacetsState(fn); reset(); }; const setGroupBy = (fn) => { setGroupByState(fn); reset(); };
  const rows = data.data?.rows ?? [];
  const from = (page - 1) * s.pageSize + 1;
  if (data.data && data.data.total !== undefined) known.current = data.data.total ?? data.data.totalAtLeast ?? 0; const total = known.current || null; const capped = data.data?.total === null || (data.data?.total === undefined && known.current >= 100000);
  const viewField = (data.data?.search?.fields ?? []).find((f) => f.choices && f.groupable !== false);
  const view = facets.find((f) => f.id === 'view')?.items[0]?.value ?? null;
  const pickView = (c) => setFacets((list) => { const rest = list.filter((f) => f.id !== 'view'); return c.value === null ? rest : [...rest, { id: 'view', kind: 'view', field: viewField.key, title: viewField.label, items: [{ label: c.label, value: c.value, node: leaf(viewField.key, 'eq', c.value) }] }]; });
  const [picked, setPicked] = useState(() => new Set());
  usePageHeader(block.relatedField || !total ? {} : { count: total });
  const selection = { selected: picked, onToggle: (id) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; }), onToggleAll: (on) => setPicked(on ? new Set(rows.map((r) => r.id)) : new Set()) };
  const columns = [
    ...(s.rowNumbers ? [{ key: '#', label: '#', width: 64, render: (r) => from + rows.indexOf(r) }] : []),
    ...(data.data?.columns ?? []).map((c) => ({ key: c.key, label: c.label, sortable: true, width: c.width ?? 180, render: (r) => <Cell type={c.type} value={r.cells[c.key]} /> })),
    ...(block.actions.row.length ? [{ key: '__actions', label: '', width: Math.max(120, block.actions.row.length * 84), align: 'right', render: (r) => <ActionBar blockId={block.id} recordId={r.id} actions={block.actions.row} state={r.actionState} className="flex justify-end gap-1 opacity-0 transition-opacity group-hover/row:opacity-100 focus-within:opacity-100" /> }] : []),
  ];
  if (!block.object) return <BlockFrame block={block} onSettings={onSettings}><p className="text-sm text-muted">Choose an object for this table in its settings.</p></BlockFrame>;
  return (
    <BlockFrame block={block} onSettings={onSettings} flush above={viewField ? (
      <div role="tablist" className="flex border-b border-line px-3.5">
        {[{ value: null, label: 'All' }, ...viewField.choices].map((c) => {
          const on = (view ?? null) === c.value;
          return <button key={c.value ?? 'all'} type="button" role="tab" aria-selected={on} onClick={() => pickView(c)} className={`-mb-px h-10 border-b-2 px-[13px] text-[12px] outline-none ${on ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-ink'}`}>{c.label}</button>;
        })}
      </div>
    ) : null} titleSuffix={block.relatedField && data.data ? `(${total})` : null} toolbar={data.data?.search ? <TableSearch meta={data.data.search} facets={facets} setFacets={setFacets} groupBy={groupBy} setGroupBy={setGroupBy} sort={sort} setSort={(v) => { setSort(typeof v === 'function' ? v(sort) : v); reset(); }} /> : <SearchInput className="w-48" label="Search" placeholder="Search" value={q} onChange={(e) => { setQ(e.target.value); reset(); }} onClear={() => setQ('')} />}>
            {data.data?.grouped ? <GroupList block={block} data={data.data} depth={0} levels={levels} filter={tree} sort={sort} columns={columns} density={s.density} /> : <>
      <DataTable selection={selection} rows={rows} columns={columns} loading={data.isPending} density={s.density} striped={s.striped} empty="No records match." sort={sort ?? undefined}
        onSort={(key) => { setSort((cur) => (cur?.key === key ? (cur.dir === 'asc' ? { key, dir: 'desc' } : null) : { key, dir: 'asc' })); reset(); }}
        footer={<PaginationBar from={from} to={from + rows.length - 1} total={total} capped={capped} hasPrev={page > 1} hasNext={data.data?.hasNext ?? from + rows.length - 1 < total} busy={data.isFetching} onPrev={() => setPage((p) => p - 1)} onNext={() => { if (data.data?.nextCursor) setCursors((c) => { const n = [...c]; n[page] = data.data.nextCursor; return n; }); setPage((p) => p + 1); }} />} />
      </>}
      <SampleNote sample={data.data?.sample} />
    </BlockFrame>
  );
}
