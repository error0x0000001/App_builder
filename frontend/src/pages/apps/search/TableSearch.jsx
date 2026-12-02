import { useMemo, useState } from 'react';
import { Button } from '../../../components/ui/Button.jsx';
import { Dialog } from '../../../components/ui/Dialog.jsx';
import { DropdownMenuLabel, DropdownMenuSeparator } from '../../../components/ui/DropdownMenu.jsx';
import { Icon } from '../../../components/ui/Icon.jsx';
import { Input } from '../../../components/ui/Input.jsx';
import { MenuChoice, RoundMenu } from '../../../components/ui/RoundMenu.jsx';
import { Select } from '../../../components/ui/Select.jsx';
import { Tag } from '../../../components/ui/Tag.jsx';
import { DATE_PRESETS, GRAINS, dateNode, describe, leaf, operandsOf, operatorsFor } from './model.js';

/**
 * Odoo's search bar for a table: facet chips and a text box ("Search Name for: …"), a Filters menu (a group per choice field, date ranges, a custom filter),
 * a Group by menu (date fields by year … day) and a Sort menu — filters, sorts and groupings are round menus, never boxes.
 * It only edits state (`facets`, `groupBy`, `sort`); TableBlock turns that into a condition tree and the server does the work.
 */
export function TableSearch({ meta, facets, setFacets, groupBy, setGroupBy, sort, setSort }) {
  const [text, setText] = useState(''); const [custom, setCustom] = useState(false);
  const fields = meta?.fields ?? [];
  const searchable = fields.filter((f) => f.searchable);
  const byKey = useMemo(() => new Map(fields.map((f) => [f.key, f])), [fields]);

  // adding an item to the facet of the same field + kind makes it an OR, as Odoo does
  const addItem = (kind, field, label, node, { toggle = false } = {}) => setFacets((list) => {
    const at = list.findIndex((f) => f.kind === kind && f.field === field.key);
    if (at < 0) return [...list, { id: `${kind}:${field.key}`, kind, field: field.key, title: field.label, items: [{ label, node }] }];
    const f = list[at]; const has = f.items.findIndex((i) => i.label === label);
    if (has >= 0) { if (!toggle) return list; const items = f.items.filter((_, i) => i !== has); return items.length ? list.map((x, i) => (i === at ? { ...f, items } : x)) : list.filter((_, i) => i !== at); }
    return list.map((x, i) => (i === at ? { ...f, items: [...f.items, { label, node }] } : x));
  });
  const selected = (kind, field, label) => facets.some((f) => f.kind === kind && f.field === field.key && f.items.some((i) => i.label === label));
  const searchFor = (field) => { const v = text.trim(); if (!v) return; addItem('text', field, v, leaf(field.key, 'contains', v)); setText(''); };

  const groupToggle = (field, grain) => setGroupBy((list) => { const key = `${field.key}:${grain ?? ''}`; return list.some((g) => g.id === key) ? list.filter((g) => g.id !== key) : [...list, { id: key, key: field.key, grain, label: grain ? `${field.label}: ${GRAINS.find((g) => g[0] === grain)[1]}` : field.label }]; });

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <div className="relative min-w-52 max-w-sm flex-1">
        <div className="flex min-h-7 flex-wrap items-center gap-1.5 rounded-[7px] border border-transparent bg-[color-mix(in_srgb,var(--ink)_5%,var(--surface))] px-2 py-0.5 focus-within:border-accent focus-within:ring-4 focus-within:ring-ring">
          <Icon name="search" className="size-4 shrink-0 text-placeholder" />
          {facets.filter((f) => f.kind !== 'view').map((f) => <Tag key={f.id} onClose={() => setFacets((l) => l.filter((x) => x.id !== f.id))}><span className="text-muted">{f.title}:</span> {f.items.map((i) => i.label).join(' or ')}</Tag>)}
          {groupBy.length > 0 && <Tag onClose={() => setGroupBy([])}><span className="text-muted">Group by:</span> {groupBy.map((g) => g.label).join(' > ')}</Tag>}
          <input aria-label="Search" value={text} onChange={(e) => setText(e.target.value)} placeholder={facets.length || groupBy.length ? '' : 'Search…'} className="min-w-24 flex-1 bg-transparent py-0.5 text-sm text-ink outline-none placeholder:text-placeholder"
            onKeyDown={(e) => { if (e.key === 'Enter' && searchable[0]) searchFor(searchable[0]); if (e.key === 'Backspace' && !text) { if (groupBy.length) setGroupBy((l) => l.slice(0, -1)); else setFacets((l) => l.slice(0, -1)); } }} />
        </div>
        {text.trim() && searchable.length > 0 && (
          <ul className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-lg border border-line bg-surface py-1 shadow-lg">
            {searchable.map((f) => <li key={f.key}><button type="button" onClick={() => searchFor(f)} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-ink hover:bg-surface-2">Search <b>{f.label}</b> for: <span className="truncate text-muted">{text.trim()}</span></button></li>)}
          </ul>
        )}
      </div>

      <RoundMenu icon="filter" label="Filters" active={facets.some((f) => f.kind !== 'text')} size="md">
        <div className="max-h-80 overflow-y-auto">
          {fields.filter((f) => f.choices).map((f) => (
            <div key={f.key}><DropdownMenuLabel>{f.label}</DropdownMenuLabel>
              {f.choices.map((c) => <MenuChoice key={c.value} selected={selected('choice', f, c.label)} onSelect={() => addItem('choice', f, c.label, leaf(f.key, 'eq', c.value), { toggle: true })}>{c.label}</MenuChoice>)}
              <DropdownMenuSeparator /></div>
          ))}
          {fields.filter((f) => f.type === 'checkbox').map((f) => (
            <div key={f.key}><DropdownMenuLabel>{f.label}</DropdownMenuLabel>
              {[['Yes', true], ['No', false]].map(([l, v]) => <MenuChoice key={l} selected={selected('choice', f, l)} onSelect={() => addItem('choice', f, l, leaf(f.key, 'eq', v), { toggle: true })}>{l}</MenuChoice>)}
              <DropdownMenuSeparator /></div>
          ))}
          {fields.filter((f) => f.dated).map((f) => (
            <div key={f.key}><DropdownMenuLabel>{f.label}</DropdownMenuLabel>
              {DATE_PRESETS.map(([l]) => <MenuChoice key={l} selected={selected('date', f, l)} onSelect={() => addItem('date', f, l, dateNode(f.key, l), { toggle: true })}>{l}</MenuChoice>)}
              <DropdownMenuSeparator /></div>
          ))}
        </div>
        <MenuChoice onSelect={() => setCustom(true)}>Add custom filter…</MenuChoice>
      </RoundMenu>

      <RoundMenu icon="layers" label="Group by" active={groupBy.length > 0} size="md">
        <div className="max-h-80 overflow-y-auto">
          {fields.filter((f) => f.groupable && !f.dated).map((f) => <MenuChoice key={f.key} selected={groupBy.some((g) => g.id === `${f.key}:`)} onSelect={() => groupToggle(f, null)}>{f.label}</MenuChoice>)}
          {fields.filter((f) => f.dated).map((f) => (
            <div key={f.key}><DropdownMenuSeparator /><DropdownMenuLabel>{f.label}</DropdownMenuLabel>
              {GRAINS.map(([g, l]) => <MenuChoice key={g} selected={groupBy.some((x) => x.id === `${f.key}:${g}`)} onSelect={() => groupToggle(f, g)}>{l}</MenuChoice>)}</div>
          ))}
        </div>
      </RoundMenu>

      <RoundMenu icon="sort" label="Sort" active={Boolean(sort)} size="md">
        <div className="max-h-80 overflow-y-auto">
          {sort && <><MenuChoice onSelect={() => setSort(null)}>Newest first (default)</MenuChoice><DropdownMenuSeparator /></>}
          {fields.map((f) => (
            <div key={f.key}>{[['asc', '↑'], ['desc', '↓']].map(([dir, arrow]) => <MenuChoice key={dir} selected={sort?.key === f.key && sort.dir === dir} onSelect={() => setSort({ key: f.key, dir })}>{f.label} {arrow}</MenuChoice>)}</div>
          ))}
        </div>
      </RoundMenu>
      {(facets.length > 0 || groupBy.length > 0) && <Button size="sm" variant="ghost" onClick={() => { setFacets([]); setGroupBy([]); }}>Clear</Button>}
      {custom && <CustomFilter fields={fields} byKey={byKey} onClose={() => setCustom(false)} onApply={(node, label) => { setFacets((l) => [...l, { id: `custom:${Date.now()}`, kind: 'custom', field: label, title: 'Filter', items: [{ label, node }] }]); setCustom(false); }} />}
    </div>
  );
}

/** Odoo's "Add custom filter" dialog: rows of field · operator · value, matched as all-of or any-of. */
function CustomFilter({ fields, onClose, onApply }) {
  const [match, setMatch] = useState('and');
  const first = fields[0];
  const [rows, setRows] = useState([{ key: first?.key ?? '', op: operatorsFor(first ?? { type: 'text' })[0][0], a: '', b: '' }]);
  const set = (i, patch) => setRows((l) => l.map((r, at) => (at === i ? { ...r, ...patch } : r)));
  const fieldOf = (k) => fields.find((f) => f.key === k);
  const valueOf = (f, r) => (operandsOf(r.op) === 2 ? [r.a, r.b] : f.type === 'checkbox' ? r.a === 'true' : r.a);
  const apply = () => {
    const nodes = rows.map((r) => { const f = fieldOf(r.key); return leaf(r.key, r.op, operandsOf(r.op) === 0 ? undefined : valueOf(f, r)); });
    const label = rows.map((r) => describe(fieldOf(r.key), r.op, operandsOf(r.op) === 0 ? undefined : valueOf(fieldOf(r.key), r))).join(match === 'and' ? ' and ' : ' or ');
    onApply(nodes.length === 1 ? nodes[0] : { op: match, conditions: nodes }, label);
  };
  return (
    <Dialog open onClose={onClose} label="Add custom filter" className="max-w-2xl">
      <div className="space-y-4 p-5">
        <h2 className="text-base font-semibold text-ink">Add custom filter</h2>
        {rows.length > 1 && <div className="flex items-center gap-2 text-sm text-muted">Match <div className="w-28"><Select aria-label="Match" options={[{ value: 'and', label: 'all' }, { value: 'or', label: 'any' }]} value={match} onChange={setMatch} /></div> of these rules</div>}
        {rows.map((r, i) => {
          const f = fieldOf(r.key); const ops = operatorsFor(f ?? { type: 'text' }); const n = operandsOf(r.op);
          return (
            <div key={i} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_1.4fr_auto]">
              <Select label={i === 0 ? 'Field' : undefined} aria-label="Field" options={fields.map((x) => ({ value: x.key, label: x.label }))} value={r.key} onChange={(v) => set(i, { key: v, op: operatorsFor(fieldOf(v))[0][0], a: '', b: '' })} />
              <Select label={i === 0 ? 'Operator' : undefined} aria-label="Operator" options={ops.map(([v, l]) => ({ value: v, label: l }))} value={r.op} onChange={(v) => set(i, { op: v })} />
              <div className="flex gap-2">
                {n >= 1 && (f?.choices ? <div className="flex-1"><Select aria-label="Value" options={f.choices.map((c) => ({ value: c.value, label: c.label }))} value={r.a} onChange={(v) => set(i, { a: v })} placeholder="Choose" /></div>
                  : f?.type === 'checkbox' ? <div className="flex-1"><Select aria-label="Value" options={[{ value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }]} value={r.a} onChange={(v) => set(i, { a: v })} placeholder="Choose" /></div>
                  : <Input aria-label="Value" type={f?.dated ? 'date' : 'text'} value={r.a} onChange={(e) => set(i, { a: e.target.value })} />)}
                {n === 2 && <Input aria-label="To" type={f?.dated ? 'date' : 'text'} value={r.b} onChange={(e) => set(i, { b: e.target.value })} />}
              </div>
              <Button size="icon" variant="ghost" aria-label="Remove rule" disabled={rows.length === 1} onClick={() => setRows((l) => l.filter((_, at) => at !== i))}><Icon name="x" className="size-4" /></Button>
            </div>
          );
        })}
        <Button size="sm" variant="ghost" onClick={() => setRows((l) => [...l, { key: first.key, op: operatorsFor(first)[0][0], a: '', b: '' }])}><Icon name="plus" />Add a rule</Button>
        <div className="flex justify-end gap-2"><Button variant="neutral" onClick={onClose}>Cancel</Button><Button onClick={apply}>Apply</Button></div>
      </div>
    </Dialog>
  );
}
