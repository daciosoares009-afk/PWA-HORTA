import { describe, expect, it } from 'vitest';
import {
  calibrate,
  estimateVolume,
  moistureStats,
  waterSaving,
  waterSummary,
} from '../shared/src/science';
import {
  configurationSchema,
  defaultConfiguration,
  telemetrySchema,
  type Reading,
} from '../shared/src/contracts';

describe('cálculos científicos', () => {
  it('exclui calibração e suspende a economia se houver acionamento sem volume', () => {
    const base = {
      occurredAt: new Date().toISOString(),
      environment: 'simulation' as const,
      responsible: 'Teste',
      notes: '',
      source: 'manual' as const,
    };
    const eventId = crypto.randomUUID();
    const water = [
      { ...base, eventId, garden: 'A' as const, volumeMl: 50 },
      { ...base, eventId: crypto.randomUUID(), garden: 'B' as const, volumeMl: 100 },
      {
        ...base,
        eventId: crypto.randomUUID(),
        garden: 'A' as const,
        volumeMl: 500,
        purpose: 'calibration' as const,
      },
    ];
    const irrigations = [
      {
        eventId,
        occurredAt: base.occurredAt,
        runtimeSeconds: 3,
        reason: 'manual',
        calibration: false,
      },
    ];
    expect(waterSummary({ water, irrigations }).saving).toBe(50);
    expect(waterSummary({ water, irrigations }).irrigationACount).toBe(1);
    const missing = { ...irrigations[0], eventId: crypto.randomUUID() };
    const partial = waterSummary({ water, irrigations: [...irrigations, missing] });
    expect(partial.saving).toBeNull();
    expect(partial.unknownVolume).toBe(1);
  });
  it('calcula economia positiva, negativa e igualdade', () => {
    expect(waterSaving(80, 100)).toBe(20);
    expect(waterSaving(120, 100)).toBe(-20);
    expect(waterSaving(100, 100)).toBe(0);
  });
  it('não interpreta dados ausentes ou zero tradicional como economia', () => {
    expect(waterSaving(null, 100)).toBeNull();
    expect(waterSaving(5, null)).toBeNull();
    expect(waterSaving(0, 0)).toBeNull();
    expect(waterSaving(NaN, 100)).toBeNull();
    expect(waterSaving(-5, 100)).toBeNull();
  });
  it('calibra cada sensor, suporta inclinação invertida e limita o índice', () => {
    expect(calibrate(3200, 3200, 1200)).toBe(0);
    expect(calibrate(1200, 3200, 1200)).toBe(100);
    expect(calibrate(2200, 3200, 1200)).toBe(50);
    expect(calibrate(2200, 1200, 3200)).toBe(50);
    expect(calibrate(900, 3200, 1200)).toBe(100);
  });
  it('rejeita ADC inválido e referências pouco separadas', () => {
    for (const raw of [0, 4095, -1, NaN, 1.5]) expect(calibrate(raw, 3200, 1200)).toBeNull();
    expect(calibrate(2200, 2000, 2001)).toBeNull();
  });
  it('estima apenas com vazão e tempo válidos', () => {
    expect(estimateVolume(8, 3)).toBe(24);
    expect(estimateVolume(8, 0)).toBe(0);
    expect(() => estimateVolume(-1, 10)).toThrow();
    expect(() => estimateVolume(8, Infinity)).toThrow();
  });
  it('valida a relação entre meta e mínimo e os limites de segurança', () => {
    expect(configurationSchema.safeParse(defaultConfiguration).success).toBe(true);
    expect(configurationSchema.safeParse({ ...defaultConfiguration, target: 36 }).success).toBe(
      false,
    );
    expect(
      configurationSchema.safeParse({ ...defaultConfiguration, pulseSeconds: 11 }).success,
    ).toBe(false);
    expect(
      configurationSchema.safeParse({ ...defaultConfiguration, maxAttempts: 100 }).success,
    ).toBe(false);
  });
  it('contabiliza durações, exclui lacunas e não interpola sensores inválidos', () => {
    const start = Date.parse('2026-11-25T12:00:00Z');
    const readings = [
      [0, 30],
      [10, 40],
      [40, 50],
      [240, 60],
      [250, null],
      [260, 40],
    ].map(([seconds, value]) => ({
      measuredAt: new Date(start + seconds! * 1000).toISOString(),
      a: { raw: value === null ? null : 2200, moisture: value },
      b: { raw: 2200, moisture: value },
    })) as Reading[];
    const stats = moistureStats(readings, 'a', 35, 55)!;
    expect(stats.mean).toBe(44);
    expect(stats.timeMean).toBe(37.5);
    expect(stats.timeDeviation).toBeCloseTo(Math.sqrt(18.75));
    expect(stats.below).toBe(10);
    expect(stats.within).toBe(30);
    expect(stats.seconds).toBe(40);
    expect(stats.gaps).toBe(220);
    expect(stats.range).toBe(30);
    expect(moistureStats([], 'a', 35, 55)).toBeNull();
  });
  it('rejeita bomba ligada com sensor inválido ou estado inconsistente', () => {
    const reading = {
      readingId: crypto.randomUUID(),
      measuredAt: new Date().toISOString(),
      a: { raw: null, moisture: null },
      b: { raw: 2200, moisture: 50 },
      pumpOn: true,
      state: 'WATERING',
      runtimeSeconds: 1,
      firmwareVersion: 'test',
      fault: null,
    };
    expect(telemetrySchema.safeParse(reading).success).toBe(false);
    expect(telemetrySchema.safeParse({ ...reading, a: { raw: 0, moisture: 100 } }).success).toBe(
      false,
    );
  });
});
