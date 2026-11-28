import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Reading, WaterRecord } from '../../shared/src/contracts';

const time = (value: number) =>
  new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Fortaleza',
  }).format(value);
const colors = { a: '#22a35b', b: '#4487be' };
export function EmptyChart({
  text = 'As leituras aparecerão aqui quando o dispositivo enviar dados.',
}: {
  text?: string;
}) {
  return (
    <div className="chart-empty">
      <div className="empty-chart-lines" />
      <p>{text}</p>
    </div>
  );
}
export function MoistureChart({
  readings,
  minimum,
  target,
}: {
  readings: Reading[];
  minimum: number;
  target: number;
}) {
  if (!readings.length) return <EmptyChart />;
  // Insert null points at long gaps; never draw continuity through a loss of data.
  const points: { time: number; A: number | null; B: number | null }[] = [];
  readings.forEach((r, i) => {
    const timestamp = Date.parse(r.measuredAt);
    if (i > 0 && timestamp - Date.parse(readings[i - 1].measuredAt) > 90000)
      points.push({ time: timestamp - 1, A: null, B: null });
    points.push({ time: timestamp, A: r.a.moisture, B: r.b.moisture });
  });
  return (
    <div
      className="chart"
      role="img"
      aria-label="Evolução do índice relativo de umidade das duas hortas"
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={points}
          margin={{ top: 12, right: 8, left: -22, bottom: 0 }}
          accessibilityLayer
        >
          <defs>
            <linearGradient id="area-a" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={colors.a} stopOpacity={0.12} />
              <stop offset="100%" stopColor={colors.a} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 5" vertical={false} stroke="var(--border)" />
          <ReferenceArea y1={minimum} y2={target} fill="#22c55e" fillOpacity={0.04} />
          <XAxis
            dataKey="time"
            type="number"
            domain={['dataMin', 'dataMax']}
            tickFormatter={time}
            tickLine={false}
            axisLine={false}
            minTickGap={48}
            tick={{ fontSize: 12, fill: 'var(--muted)' }}
          />
          <YAxis
            domain={[0, 100]}
            tickFormatter={(v) => `${v}%`}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 12, fill: 'var(--muted)' }}
          />
          <Tooltip
            labelFormatter={(v) => time(Number(v))}
            formatter={(v, name) => [
              `${Number(v).toFixed(1)}%`,
              name === 'A' ? 'Horta A · automatizada' : 'Horta B · tradicional',
            ]}
            contentStyle={{
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: 12,
              color: 'var(--text)',
            }}
          />
          <Area
            name="A"
            type="linear"
            dataKey="A"
            stroke={colors.a}
            fill="url(#area-a)"
            strokeWidth={2.5}
            dot={false}
            isAnimationActive={false}
            connectNulls={false}
          />
          <Area
            name="B"
            type="linear"
            dataKey="B"
            stroke={colors.b}
            fill="transparent"
            strokeWidth={2}
            strokeDasharray="5 4"
            dot={false}
            isAnimationActive={false}
            connectNulls={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
export function WaterChart({ water }: { water: WaterRecord[] }) {
  if (!water.length)
    return <EmptyChart text="Registre o consumo de água para começar a comparação." />;
  const groups = new Map<string, { day: string; A: number; B: number }>();
  for (const w of water) {
    if (w.purpose === 'calibration') continue;
    const day = new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      timeZone: 'America/Fortaleza',
    }).format(new Date(w.occurredAt));
    const item = groups.get(day) ?? { day, A: 0, B: 0 };
    item[w.garden] += w.volumeMl / 1000;
    groups.set(day, item);
  }
  return (
    <div className="chart" role="img" aria-label="Consumo de água por dia em litros">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={[...groups.values()].reverse()}
          margin={{ top: 10, left: -20, right: 4 }}
          barGap={8}
          accessibilityLayer
        >
          <CartesianGrid strokeDasharray="3 5" vertical={false} stroke="var(--border)" />
          <XAxis
            dataKey="day"
            tickLine={false}
            axisLine={false}
            tick={{ fill: 'var(--muted)', fontSize: 12 }}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            tick={{ fill: 'var(--muted)', fontSize: 12 }}
            unit=" L"
          />
          <Tooltip
            formatter={(v, name) => [
              `${Number(v).toFixed(3)} L`,
              name === 'A' ? 'Horta A' : 'Horta B',
            ]}
            contentStyle={{
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: 12,
            }}
            cursor={{ fill: 'var(--soft)' }}
          />
          <Legend
            formatter={(v) => (v === 'A' ? 'Automatizada' : 'Tradicional')}
            iconType="circle"
            wrapperStyle={{ fontSize: 12 }}
          />
          <Bar
            dataKey="A"
            fill={colors.a}
            radius={[5, 5, 0, 0]}
            maxBarSize={36}
            isAnimationActive={false}
          />
          <Bar
            dataKey="B"
            fill={colors.b}
            radius={[5, 5, 0, 0]}
            maxBarSize={36}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
