import { useInfiniteQuery } from '@tanstack/react-query';
import { useContext, useState } from 'react';
import { appsApi } from '../../../api/endpoints.js';
import { Button } from '../../../components/ui/Button.jsx';
import { DataTable } from '../../../components/ui/DataTable.jsx';
import { Icon } from '../../../components/ui/Icon.jsx';
import { Spinner } from '../../../components/ui/Spinner.jsx';
import { RecordContext, useBlockData } from '../useApps.js';
import { andNodes } from './model.js';

const NUMBER = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });

/**
 * Odoo's grouped list (web_read_group): a header per group with its count and sums; opening a group loads its rows — or, with a second group-by, the next
 * level of groups inside it. Every level is one server call carrying the parent group's condition, so nothing is loaded until it is opened.
 */
export function GroupList({ block, data, depth, levels, filter, sort, columns, density }) {
  const [open, setOpen] = useState(() => new Set());
  if (!data) return <div className="grid place-items-center py-10"><Spinner className="size-5" /></div>;
  if (!data.groups.length) return <p className="py-6 text-center text-sm text-muted">No records match.</p>;
  const toggle = (id) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const labelOf = (k) => data.columns?.find((c) => `sum:${c.key}` === k)?.label ?? k.split(':')[1];
  return (
    <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
      {data.groups.map((g) => {
        const id = String(g.key ?? '∅'); const isOpen = open.has(id); const inner = andNodes(filter, g.node);
        return (
          <div key={id}>
            <button type="button" aria-expanded={isOpen} onClick={() => toggle(id)} className="flex w-full items-center gap-2 px-3 py-2.5 text-left outline-none hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-ring">
              <Icon name={isOpen ? 'chevron-down' : 'chevron-right'} className="size-4 shrink-0 text-muted" />
              {g.color && <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: `var(--fi-${g.color}, var(--accent))` }} />}
              <span className="truncate text-sm font-semibold text-ink">{g.label}</span><span className="text-sm text-muted">({g.count.toLocaleString()})</span>
              <span className="ml-auto flex flex-wrap justify-end gap-x-5 text-sm tabular-nums text-muted">{Object.entries(g.aggregates).map(([k, v]) => <span key={k}>{labelOf(k)}: <b className="font-semibold text-ink">{NUMBER.format(Number(v))}</b></span>)}</span>
            </button>
            {isOpen && <div className="border-t border-line bg-surface-2/40 p-2 sm:pl-6">{depth < levels.length - 1 ? <GroupLevel block={block} levels={levels} depth={depth + 1} filter={inner} sort={sort} columns={columns} density={density} /> : <GroupRows block={block} filter={inner} sort={sort} columns={columns} density={density} />}</div>}
          </div>
        );
      })}
      {data.hasMore && <p className="px-3 py-2 text-xs text-muted">Showing the first groups — add a filter to narrow them.</p>}
    </div>
  );
}

function GroupLevel({ block, levels, depth, filter, sort, columns, density }) {
  const q = useBlockData(block.id, { groupBy: levels[depth], filter: filter ? JSON.stringify(filter) : undefined });
  return <GroupList block={block} data={q.data} depth={depth} levels={levels} filter={filter} sort={sort} columns={columns} density={density} />;
}

/** The rows of one group: first page, then "Load more" with the server's cursor (keyset, never OFFSET). */
function GroupRows({ block, filter, sort, columns, density }) {
  const { recordId } = useContext(RecordContext);
  const q = useInfiniteQuery({
    queryKey: ['group-rows', block.id, JSON.stringify(filter), sort?.key, sort?.dir, recordId],
    initialPageParam: undefined,
    queryFn: ({ pageParam }) => appsApi.data(block.id, { filter: filter ? JSON.stringify(filter) : undefined, sort: sort?.key, dir: sort?.dir, pageSize: 20, cursor: pageParam, ...(recordId ? { recordId } : {}) }),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const rows = q.data?.pages.flatMap((p) => p.rows) ?? [];
  return (
    <div className="space-y-2">
      <DataTable rows={rows} columns={columns} loading={q.isPending} density={density} striped={false} empty="No records." />
      {q.hasNextPage && <div className="flex justify-center"><Button size="sm" variant="neutral" loading={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>Load more</Button></div>}
    </div>
  );
}
