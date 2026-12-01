import { BlockFrame } from './BlockFrame.jsx';
import { useHomeData } from './home/homeParts.jsx';

const periodOf = (hour) => (hour < 5 ? 'night' : hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : hour < 21 ? 'evening' : 'night');

/** A banner in the navigation's colour: the date and time of day in small capitals, a big greeting. */
export default function HomeHeroBlock({ block, onSettings }) {
  const s = block.settings; const d = useHomeData();
  const now = new Date();
  const date = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase();
  const title = s.title.replaceAll('{firstName}', d.user.firstName).replaceAll('{name}', `${d.user.firstName} ${d.user.lastName}`.trim());
  return (
    <BlockFrame block={block} onSettings={onSettings} bare hideHeader>
      <section className="relative overflow-hidden rounded-2xl px-5 py-6 sm:px-8 sm:py-8" style={{ background: `linear-gradient(120deg, var(--sidebar), color-mix(in srgb, var(--sidebar) 80%, var(--accent)))`, color: 'var(--sidebar-ink)' }}>
        <svg aria-hidden="true" viewBox="0 0 200 200" className="pointer-events-none absolute -right-8 -top-10 h-64 w-64 opacity-25 sm:-right-4"><circle cx="100" cy="100" r="86" fill="none" stroke="var(--accent)" strokeWidth="26" /><circle cx="100" cy="100" r="46" fill="none" stroke="var(--accent)" strokeWidth="12" opacity="0.6" /></svg>
        <div className="relative">
          {s.showDate && <p className="font-mono text-[11px] font-medium uppercase tracking-[0.18em] opacity-70">{date} · {periodOf(now.getHours())}</p>}
          <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
          {s.subtitle && <p className="mt-2 max-w-xl text-sm opacity-75">{s.subtitle}</p>}
        </div>
      </section>
    </BlockFrame>
  );
}
