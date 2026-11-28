import { lazy, Suspense } from 'react';
import type { Reading, WaterRecord } from '../../shared/src/contracts';

const Moisture = lazy(() => import('./ChartContent').then((m) => ({ default: m.MoistureChart })));
const Water = lazy(() => import('./ChartContent').then((m) => ({ default: m.WaterChart })));
const fallback = <div className="chart skeleton" aria-label="Carregando gráfico" />;
export function MoistureChart(props: { readings: Reading[]; minimum: number; target: number }) {
  return (
    <Suspense fallback={fallback}>
      <Moisture {...props} />
    </Suspense>
  );
}
export function WaterChart(props: { water: WaterRecord[] }) {
  return (
    <Suspense fallback={fallback}>
      <Water {...props} />
    </Suspense>
  );
}
