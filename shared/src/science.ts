import type { Reading, Snapshot } from './contracts';
import { calibrationSchema } from './contracts';

export function calibrate(raw: number, dry: number, wet: number): number | null {
  if (!Number.isInteger(raw) || raw <= 0 || raw >= 4095) return null;
  if (!calibrationSchema.safeParse({ dry, wet }).success) return null;
  return Math.max(0, Math.min(100, ((raw - dry) / (wet - dry)) * 100));
}
export function waterSaving(automated: number | null, traditional: number | null): number | null {
  if (
    automated === null ||
    traditional === null ||
    !Number.isFinite(automated) ||
    !Number.isFinite(traditional) ||
    automated < 0 ||
    traditional <= 0
  )
    return null;
  return ((traditional - automated) / traditional) * 100;
}
export function waterSummary(data: Pick<Snapshot, 'water' | 'irrigations'>) {
  const aRecords = data.water.filter((w) => w.garden === 'A' && w.purpose !== 'calibration'),
    bRecords = data.water.filter((w) => w.garden === 'B' && w.purpose !== 'calibration');
  const a = aRecords.reduce((sum, w) => sum + w.volumeMl, 0),
    b = bRecords.reduce((sum, w) => sum + w.volumeMl, 0);
  const irrigations = data.irrigations.filter((e) => !e.calibration),
    known = new Set(aRecords.map((w) => w.eventId));
  const unknownVolume = irrigations.filter((e) => !known.has(e.eventId)).length;
  return {
    a,
    b,
    aCount: aRecords.length,
    bCount: bRecords.length,
    unknownVolume,
    saving: waterSaving(aRecords.length && !unknownVolume ? a : null, bRecords.length ? b : null),
    irrigationACount: new Set([...irrigations.map((e) => e.eventId), ...known]).size,
    runtime: irrigations.reduce((sum, e) => sum + e.runtimeSeconds, 0),
  };
}
export function estimateVolume(flow: number, seconds: number): number {
  if (!Number.isFinite(flow) || !Number.isFinite(seconds) || flow <= 0 || seconds < 0)
    throw new Error('Vazão e duração inválidas.');
  return flow * seconds;
}
export function moistureStats(
  readings: Reading[],
  garden: 'a' | 'b',
  minimum: number,
  target: number,
) {
  const values = readings.map((r) => r[garden].moisture).filter((v): v is number => v !== null);
  if (!values.length) return null;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  let weightedSum = 0,
    weightedSquares = 0;
  let seconds = 0,
    below = 0,
    within = 0,
    above = 0,
    gaps = 0;
  // Left-held intervals; gaps above 90 s and invalid values are never interpolated.
  for (let i = 0; i < readings.length - 1; i++) {
    const duration =
      (Date.parse(readings[i + 1].measuredAt) - Date.parse(readings[i].measuredAt)) / 1000;
    const v = readings[i][garden].moisture;
    if (duration <= 0) continue;
    if (duration > 90 || v === null || readings[i + 1][garden].moisture === null) {
      gaps += duration;
      continue;
    }
    seconds += duration;
    weightedSum += v * duration;
    weightedSquares += v * v * duration;
    if (v < minimum) below += duration;
    else if (v > target) above += duration;
    else within += duration;
  }
  return {
    count: values.length,
    mean,
    min: Math.min(...values),
    max: Math.max(...values),
    deviation: Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length),
    range: Math.max(...values) - Math.min(...values),
    below,
    within,
    above,
    seconds,
    gaps,
    timeMean: seconds > 0 ? weightedSum / seconds : null,
    timeDeviation:
      seconds > 0
        ? Math.sqrt(Math.max(0, weightedSquares / seconds - (weightedSum / seconds) ** 2))
        : null,
  };
}
