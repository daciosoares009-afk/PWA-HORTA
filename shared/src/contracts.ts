import { z } from 'zod';

export const environmentSchema = z.enum(['simulation', 'real']);
export type Environment = z.infer<typeof environmentSchema>;
export const gardenSchema = z.enum(['A', 'B']);
export type GardenId = z.infer<typeof gardenSchema>;
export const configurationSchema = z
  .object({
    automatic: z.boolean(),
    minimum: z.number().min(5).max(85),
    target: z.number().min(10).max(95),
    pulseSeconds: z.number().int().min(1).max(10),
    soakSeconds: z.number().int().min(10).max(600),
    cooldownSeconds: z.number().int().min(10).max(3600),
    maxRuntimeSeconds: z.number().int().min(10).max(120),
    maxAttempts: z.number().int().min(1).max(5),
  })
  .strict()
  .refine((c) => c.target >= c.minimum + 5, {
    message: 'A meta deve ficar pelo menos 5 pontos acima do limite mínimo.',
    path: ['target'],
  })
  .refine((c) => c.maxRuntimeSeconds >= c.pulseSeconds, {
    message: 'O limite acumulado deve comportar ao menos um pulso.',
    path: ['maxRuntimeSeconds'],
  });
export type Configuration = z.infer<typeof configurationSchema>;
export const defaultConfiguration: Configuration = {
  automatic: false,
  minimum: 35,
  target: 55,
  pulseSeconds: 3,
  soakSeconds: 30,
  cooldownSeconds: 30,
  maxRuntimeSeconds: 30,
  maxAttempts: 3,
};
export const calibrationSchema = z
  .object({
    dry: z.number().int().min(1).max(4094),
    wet: z.number().int().min(1).max(4094),
  })
  .strict()
  .refine((v) => Math.abs(v.dry - v.wet) >= 100, 'Referências muito próximas.');
export const sampleSchema = z
  .object({
    raw: z.number().int().min(0).max(4095).nullable(),
    moisture: z.number().min(0).max(100).nullable(),
  })
  .strict()
  .refine(
    (v) => v.moisture === null || (v.raw !== null && v.raw > 0 && v.raw < 4095),
    'Leitura calibrada exige ADC válido.',
  );
export const controlStates = ['IDLE', 'WATERING', 'SOAKING', 'COOLDOWN', 'ERROR'] as const;
export const telemetrySchema = z
  .object({
    readingId: z.uuid(),
    measuredAt: z.iso.datetime(),
    a: sampleSchema,
    b: sampleSchema,
    pumpOn: z.boolean(),
    state: z.enum(controlStates),
    runtimeSeconds: z.number().min(0).max(86400),
    firmwareVersion: z.string().min(1).max(40),
    fault: z
      .enum([
        'SENSOR_INVALID',
        'RUNTIME_LIMIT',
        'ATTEMPT_LIMIT',
        'NOT_CALIBRATED',
        'QUEUE_FULL',
        'HARDWARE_LOCKED',
      ])
      .nullable(),
  })
  .strict()
  .refine((v) => v.pumpOn === (v.state === 'WATERING'), 'Estado da bomba inconsistente.')
  .refine(
    (v) => !(v.pumpOn && (v.a.moisture === null || v.a.raw === null || v.fault !== null)),
    'Bomba ligada com leitura inválida.',
  );
export type Telemetry = z.infer<typeof telemetrySchema>;
export type Reading = Telemetry & { environment: Environment; deviceId: string };
export const waterSchema = z
  .object({
    eventId: z.uuid(),
    garden: gardenSchema,
    volumeMl: z.number().positive().max(100000),
    occurredAt: z.iso.datetime(),
    responsible: z.string().trim().min(2).max(100),
    notes: z.string().trim().max(1000).default(''),
  })
  .strict();
export const deviceWaterSchema = z
  .object({
    eventId: z.uuid(),
    volumeMl: z.number().positive().max(100000),
    runtimeSeconds: z.number().positive().max(120),
    flowMlPerSecond: z.number().positive().max(500),
    occurredAt: z.iso.datetime(),
    reason: z.enum(['automatic', 'manual']),
  })
  .strict()
  .refine(
    (v) => Math.abs(v.volumeMl - v.runtimeSeconds * v.flowMlPerSecond) < 0.1,
    'Volume incompatível com a vazão.',
  );
export const commandSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('START_DEMO'),
      payload: z.object({ historyHours: z.union([z.literal(0), z.literal(6)]) }).strict(),
    })
    .strict(),
  z
    .object({
      type: z.literal('MANUAL'),
      payload: z
        .object({ seconds: z.number().int().min(1).max(10), calibration: z.boolean().optional() })
        .strict(),
    })
    .strict(),
  z.object({ type: z.literal('STOP'), payload: z.object({}).strict() }).strict(),
  z.object({ type: z.literal('CONFIG'), payload: configurationSchema }).strict(),
  z
    .object({
      type: z.literal('CALIBRATE_SENSOR'),
      payload: z
        .object({
          garden: gardenSchema,
          dry: z.number().int().min(1).max(4094),
          wet: z.number().int().min(1).max(4094),
          conditions: z.string().trim().min(5).max(500),
        })
        .strict()
        .refine((v) => Math.abs(v.dry - v.wet) >= 100, 'Referências muito próximas.'),
    })
    .strict(),
  z
    .object({
      type: z.literal('CALIBRATE_FLOW'),
      payload: z
        .object({
          flowMlPerSecond: z.number().positive().max(500),
          conditions: z.string().trim().min(5).max(500),
          trials: z
            .array(
              z
                .object({
                  eventId: z.uuid(),
                  volumeMl: z.number().positive().max(100000),
                  runtimeSeconds: z.number().positive().max(120),
                })
                .strict(),
            )
            .min(1)
            .max(10),
        })
        .strict(),
    })
    .strict(),
  z.object({ type: z.literal('DISCONNECT'), payload: z.object({}).strict() }).strict(),
  z.object({ type: z.literal('SENSOR_FAILURE'), payload: z.object({}).strict() }).strict(),
  z.object({ type: z.literal('RECOVER'), payload: z.object({}).strict() }).strict(),
  z
    .object({
      type: z.literal('MANUAL_B'),
      payload: z.object({ volumeMl: z.number().positive().max(100000) }).strict(),
    })
    .strict(),
]);
export type CommandInput = z.infer<typeof commandSchema>;
export type DeviceCommand = CommandInput & {
  commandId: string;
  expiresAt: string;
  createdAt: string;
  status: 'pending' | 'accepted' | 'rejected' | 'expired';
  message?: string;
};
export type WaterRecord = {
  eventId: string;
  garden: GardenId;
  volumeMl: number;
  occurredAt: string;
  source: 'estimated' | 'manual' | 'measured';
  responsible: string;
  notes: string;
  runtimeSeconds?: number;
  environment: Environment;
  purpose?: 'experiment' | 'calibration';
  revision?: number;
};
export const irrigationSchema = z
  .object({
    eventId: z.uuid(),
    occurredAt: z.iso.datetime().nullable(),
    runtimeSeconds: z.number().positive().max(120),
    flowMlPerSecond: z.number().positive().max(500).nullable(),
    reason: z.enum(['automatic', 'manual']),
    calibration: z.boolean().default(false),
  })
  .strict();
export const logSchema = z
  .object({
    occurredAt: z.iso.datetime(),
    garden: gardenSchema,
    responsible: z.string().trim().min(2).max(100),
    species: z.enum(['rúcula', 'coentro']),
    activity: z.string().trim().min(2).max(100),
    germinationObserved: z.boolean(),
    germinatedCount: z.number().int().min(0).max(10000).nullable(),
    heightCm: z.number().min(0).max(300).nullable(),
    leafCount: z.number().int().min(0).max(1000).nullable(),
    visualCondition: z.string().trim().max(500),
    volumeMl: z.number().min(0).max(100000).nullable(),
    interventionMinutes: z.number().min(0).max(1440),
    notes: z.string().trim().max(2000),
  })
  .strict();
export type ExperimentalLog = z.infer<typeof logSchema> & {
  _id: string;
  revision: number;
  environment: Environment;
  updatedAt: string;
};
export type CalibrationView = {
  _id: string;
  garden: GardenId;
  kind: 'sensor' | 'flow';
  dry?: number;
  wet?: number;
  flowMlPerSecond?: number;
  conditions: string;
  calibratedAt: string;
};
export type IrrigationView = {
  eventId: string;
  occurredAt: string;
  runtimeSeconds: number;
  reason: string;
  calibration: boolean;
};
export type UserView = {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'operator' | 'visitor';
};
export type Snapshot = {
  environment: Environment;
  readings: Reading[];
  water: WaterRecord[];
  latest: Reading | null;
  device: {
    deviceId: string;
    lastSeenAt: string | null;
    firmwareVersion: string | null;
    controlsEnabled?: boolean;
  } | null;
  commands: DeviceCommand[];
  configuration: Configuration;
  count: number;
  waterCount: number;
  truncated: boolean;
  calibrations: CalibrationView[];
  irrigations: IrrigationView[];
  logs: ExperimentalLog[];
  window: { from: string; to: string };
  unplacedCount: number;
};
