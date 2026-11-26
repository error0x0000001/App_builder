import { Spinner } from '../../../components/ui/Spinner.jsx';
import { cn } from '../../../lib/cn.js';
import { useBlockData } from '../useApps.js';
import { BlockFrame, SampleNote } from './BlockFrame.jsx';

const NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const TINT = { brand: 'bg-accent-soft text-link', blue: 'bg-(--fi-blue)/15 text-(--fi-blue)', green: 'bg-success/15 text-success', amber: 'bg-warning/15 text-warning', pink: 'bg-(--fi-pink)/15 text-(--fi-pink)', purple: 'bg-(--fi-purple)/15 text-(--fi-purple)', teal: 'bg-(--fi-teal)/15 text-(--fi-teal)' };

/** Month, week or day. The server sends the month, today, the settings and the events; this only lays out the days. */
export default function CalendarBlock({ block, onSettings }) {
  const data = useBlockData(block.id, {});
  if (!block.object) return <BlockFrame block={block} onSettings={onSettings}><p className="text-sm text-muted">Choose an object for this calendar in its settings.</p></BlockFrame>;
  const d = data.data;
  let grid = null;
  if (d) {
    const [y, m] = d.month.split('-').map(Number);
    const start = d.weekStart === 'sunday' ? 0 : 1;
    const order = Array.from({ length: 7 }, (_, i) => (i + start) % 7).filter((w) => d.showWeekends || (w !== 0 && w !== 6));
    const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() - start + 7) % 7; const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)]; while (cells.length % 7) cells.push(null);
    const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
    const dow = (day) => new Date(Date.UTC(y, m - 1, day)).getUTCDay();
    const iso = (day) => `${d.month}-${String(day).padStart(2, '0')}`;
    const on = (day) => (day ? d.events.filter((e) => iso(day) >= e.start && iso(day) <= e.end) : []);
    const todayDay = d.today?.startsWith(d.month) ? Number(d.today.slice(8)) : null;
    const todayWeek = weeks.find((w) => w.includes(todayDay)) ?? weeks[0];
    const shown = d.view === 'day' ? [[todayDay ?? 1]] : d.view === 'week' ? [todayWeek] : weeks;
    const cols = d.view === 'day' ? 1 : order.length;
    grid = (
      <div className="space-y-2">
        <p className="text-sm font-semibold text-ink">{MONTHS[m - 1]} {y}<span className="ml-2 text-xs font-normal text-muted">{d.view === 'month' ? 'Month' : d.view === 'week' ? 'Week' : 'Day'}</span></p>
        <div className="grid overflow-hidden rounded-lg text-xs ring-1 ring-line" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {(d.view === 'day' ? [NAMES[dow(shown[0][0])]] : order.map((w) => NAMES[w])).map((w) => <div key={w} className="bg-surface-2 px-2 py-1.5 font-semibold text-muted">{w}</div>)}
          {(d.view === 'day' ? shown.flat() : shown.flatMap((w) => w.filter((_, k) => order.includes((k + start) % 7)))).map((day, i) => (
            <div key={i} className={cn('p-1.5', d.view === 'day' ? 'min-h-40' : 'min-h-20', !day ? 'bg-surface-2/60' : 'bg-surface', day && 'border-t border-line')}>
              <p className={cn('inline-grid size-5 place-items-center rounded-full text-muted', day === todayDay && 'bg-accent font-semibold text-white')}>{day}</p>
              {on(day).slice(0, d.view === 'month' ? 3 : 8).map((e) => <p key={e.id} className={cn('mt-0.5 truncate rounded px-1.5 py-0.5', TINT[e.color] ?? TINT.brand)}>{e.title}</p>)}
            </div>
          ))}
        </div>
      </div>
    );
  }
  return <BlockFrame block={block} onSettings={onSettings}>{d ? grid : <div className="grid place-items-center py-8"><Spinner /></div>}<SampleNote sample={d?.sample} /></BlockFrame>;
}
