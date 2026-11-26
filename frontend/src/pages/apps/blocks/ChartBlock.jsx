import { AreaChart, ChartLegend } from '../../../components/ui/charts/AreaChart.jsx';
import { Bars, Funnel, Gauge, PALETTE, Progress, Radar, Treemap } from '../../../components/ui/charts/ChartKit.jsx';
import { Donut } from '../../../components/ui/charts/Donut.jsx';
import { Sparkline } from '../../../components/ui/charts/Sparkline.jsx';
import { Spinner } from '../../../components/ui/Spinner.jsx';
import { cn } from '../../../lib/cn.js';
import { useBlockData } from '../useApps.js';
import { BlockFrame, SampleNote } from './BlockFrame.jsx';

const COLOR = { brand: 'var(--accent)', gray: 'var(--muted)', blue: 'var(--fi-blue)', green: 'var(--success)', amber: 'var(--warning)', red: 'var(--danger)', purple: 'var(--fi-purple)', pink: 'var(--fi-pink)', teal: 'var(--fi-teal)', indigo: 'var(--fi-indigo)' };
const MEASURE = { count: 'Records', sum: 'Total', avg: 'Average', min: 'Smallest', max: 'Largest' };

/** The chart kinds draw what the server aggregated (sorted, grouped and split into series there). */
export default function ChartBlock({ block, onSettings }) {
  const s = block.settings; const data = useBlockData(block.id, {}); const d = data.data;
  const color = COLOR[s.color] ?? COLOR.brand;
  if (!block.object) return <BlockFrame block={block} onSettings={onSettings} card><p className="text-sm text-muted">Choose an object for this chart in its settings.</p></BlockFrame>;
  let body = <div className="grid place-items-center py-10"><Spinner /></div>; let legend = null;
  if (d) {
    const measure = MEASURE[d.measure.fn]; const items = d.series.map((x, i) => ({ label: x.label, value: x.value, color: PALETTE[i % PALETTE.length] }));
    const items2 = d.groups?.map((g, i) => ({ label: g.label, color: PALETTE[i % PALETTE.length] }));
    const delta = <p className={cn('mt-2 text-sm font-medium', d.kpi.delta >= 0 ? 'text-success' : 'text-danger')}>{d.kpi.delta >= 0 ? '+' : ''}{d.kpi.delta}% vs. last period</p>;
    switch (d.type) {
      case 'kpi': body = <div className="py-2"><p className="text-4xl font-semibold tracking-tight text-ink">{d.kpi.value.toLocaleString()}</p><p className="mt-1 text-sm text-muted">{measure}{d.measure.fn !== 'count' && d.measure.field ? ` of ${d.measure.field}` : ''}</p>{delta}</div>; break;
      case 'spark': body = <div className="space-y-2 py-1"><p className="text-4xl font-semibold tracking-tight text-ink">{d.kpi.value.toLocaleString()}</p><p className="text-sm text-muted">{measure}{d.measure.fn !== 'count' && d.measure.field ? ` of ${d.measure.field}` : ''}</p>{delta}<Sparkline values={d.spark} color={color} label="Trend" /></div>; break;
      case 'pie': case 'donut': body = <Donut data={items} thickness={d.type === 'pie' ? 74 : 20} size={d.type === 'pie' ? 160 : 148} centerValue={d.type === 'pie' ? '' : d.total.toLocaleString()} centerLabel={d.type === 'pie' ? '' : measure} />; break;
      case 'line': case 'area': {
        const series = d.groups?.length ? d.groups.map((g, i) => ({ key: g.label, label: g.label, color: PALETTE[i % PALETTE.length], values: g.values })) : [{ key: 'v', label: measure, color, values: d.series.map((x) => x.value) }];
        body = <AreaChart labels={d.series.map((x) => x.label)} series={series} every={Math.ceil(d.series.length / 6)} smooth={s.smooth} fill={d.type === 'area'} />;
        legend = d.groups?.length ? items2 : [{ label: measure, color }]; break;
      }
      case 'radar': body = <Radar data={d.series} color={color} />; break;
      case 'funnel': body = <Funnel data={d.series} />; break;
      case 'treemap': body = <Treemap data={d.series} />; break;
      case 'gauge': body = <Gauge value={d.total} goal={d.goal} label={measure} color={color} />; break;
      case 'progress': body = <Progress data={d.series} goal={d.goal} color={color} />; break;
      default: body = <Bars data={d.series} groups={d.groups} horizontal={d.type === 'hbar'} stacked={s.stacked} color={color} showLabels={s.showLabels} />; legend = items2 ?? null;
    }
  }
  const showLegend = s.showLegend && legend && legend.length > 0;
  return (
    <BlockFrame block={block} onSettings={onSettings} card>
      <div className={cn(showLegend && s.legendPosition === 'right' && 'flex items-start gap-6')}><div className="min-w-0 flex-1">{body}</div>{showLegend && <div className={s.legendPosition === 'right' ? 'w-36 shrink-0 pt-2' : 'pt-2'}><ChartLegend items={legend} /></div>}</div>
      <SampleNote sample={d?.sample} />
    </BlockFrame>
  );
}
