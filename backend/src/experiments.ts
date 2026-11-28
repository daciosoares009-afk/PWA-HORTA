import { Router } from 'express';
import type { Types } from 'mongoose';
import { z } from 'zod';
import {
  commandSchema,
  environmentSchema,
  logSchema,
  type CommandInput,
  type Environment,
} from '../../shared/src/contracts';
import { moistureStats, waterSummary } from '../../shared/src/science';
import { csrf, operator, type AuthRequest } from './auth';
import {
  AuditLog,
  Calibration,
  Experiment,
  ExperimentLog,
  Garden,
  IrrigationEvent,
  SensorReading,
  WaterConsumption,
} from './models';

export async function validateFlow(
  input: CommandInput,
  deviceId: string,
  environment: Environment,
) {
  if (input.type !== 'CALIBRATE_FLOW') return;
  const trials = input.payload.trials;
  if (new Set(trials.map((t) => t.eventId)).size !== trials.length)
    throw new Error('Ensaios repetidos.');
  for (const trial of trials) {
    const event = await IrrigationEvent.findOne({
      eventId: trial.eventId,
      deviceId,
      environment,
      calibration: true,
    });
    if (!event || !event.occurredAt || Math.abs(event.runtimeSeconds - trial.runtimeSeconds) > 0.01)
      throw new Error('Selecione ensaios de calibração confirmados pelo dispositivo.');
  }
  const average = trials.reduce((sum, t) => sum + t.volumeMl / t.runtimeSeconds, 0) / trials.length;
  if (Math.abs(average - input.payload.flowMlPerSecond) > 0.001)
    throw new Error('Vazão média incompatível com os ensaios.');
}
export async function persistCalibration(command: {
  type: string;
  payload: unknown;
  environment: string;
  deviceId: string;
  requestedBy: Types.ObjectId;
}) {
  const input = commandSchema.parse({ type: command.type, payload: command.payload });
  if (input.type !== 'CALIBRATE_SENSOR' && input.type !== 'CALIBRATE_FLOW') return;
  const payload = input.payload;
  await Calibration.create({
    ...payload,
    deviceId: command.deviceId,
    environment: command.environment,
    kind: input.type === 'CALIBRATE_SENSOR' ? 'sensor' : 'flow',
    garden: 'garden' in payload ? payload.garden : 'A',
    calibratedAt: new Date(),
    createdBy: command.requestedBy,
  });
  if (input.type === 'CALIBRATE_FLOW')
    for (const trial of input.payload.trials) {
      await WaterConsumption.updateOne(
        { environment: command.environment, eventId: trial.eventId },
        {
          $set: {
            volumeMl: trial.volumeMl,
            source: 'measured',
            purpose: 'calibration',
            notes: input.payload.conditions,
          },
          $setOnInsert: {
            garden: 'A',
            deviceId: command.deviceId,
            occurredAt: (await IrrigationEvent.findOne({
              environment: command.environment,
              eventId: trial.eventId,
            }))!.occurredAt,
            responsible: command.deviceId,
            runtimeSeconds: trial.runtimeSeconds,
          },
        },
        { upsert: true },
      );
    }
}

const idSchema = z.string().regex(/^[a-f0-9]{24}$/i);
const logFields = (value: Record<string, unknown>) =>
  logSchema.parse(
    Object.fromEntries(
      Object.keys(logSchema.shape).map((key) => [
        key,
        key === 'occurredAt' && value[key] instanceof Date ? value[key].toISOString() : value[key],
      ]),
    ),
  );
export const csvCell = (value: unknown) => {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^\s*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
};
export function createExperimentRouter(notify: (env: Environment) => void) {
  const router = Router();
  const envOf = (req: AuthRequest) => environmentSchema.parse(req.query.environment);
  router.get('/logs', async (req, res) => {
    const filter = z
      .object({
        garden: z.enum(['A', 'B']).optional(),
        species: z.enum(['rúcula', 'coentro']).optional(),
      })
      .parse(req.query);
    res.json(
      await ExperimentLog.find({ environment: envOf(req), ...filter })
        .select('-revisions')
        .sort({ occurredAt: -1 })
        .limit(500)
        .lean(),
    );
  });
  router.post('/logs', csrf, operator, async (req: AuthRequest, res) => {
    const environment = envOf(req),
      entry = logSchema.parse(req.body);
    if (Date.parse(entry.occurredAt) > Date.now() + 30000) {
      res.status(400).json({ message: 'Data futura não permitida.' });
      return;
    }
    const log = await ExperimentLog.create({
      ...entry,
      environment,
      createdBy: req.user!.id,
      revisions: [{ revision: 0, actor: req.user!.id, at: new Date(), entry }],
    });
    await AuditLog.create({
      actor: req.user!.id,
      action: 'log.created',
      environment,
      targetId: log.id,
      details: { after: entry, revision: 0 },
    });
    notify(environment);
    res.status(201).json(log);
  });
  router.post('/logs/:id', csrf, operator, async (req: AuthRequest, res) => {
    const id = idSchema.parse(req.params.id),
      environment = envOf(req);
    const input = z
      .object({ revision: z.number().int().min(0), entry: logSchema })
      .strict()
      .parse(req.body);
    if (Date.parse(input.entry.occurredAt) > Date.now() + 30000) {
      res.status(400).json({ message: 'Data futura não permitida.' });
      return;
    }
    const previous = await ExperimentLog.findOne({
      _id: id,
      environment,
      revision: input.revision,
    });
    if (!previous) {
      res.status(409).json({ message: 'Registro alterado ou não encontrado. Atualize os dados.' });
      return;
    }
    if (previous.revisions.length >= 200) {
      res.status(409).json({
        message: 'Limite de 200 revisões atingido. Registre nova observação vinculada no diário.',
      });
      return;
    }
    const initial = previous.revisions.length
      ? []
      : [
          {
            revision: input.revision,
            actor: previous.createdBy.toString(),
            at: previous.createdAt,
            entry: logFields(previous.toObject()),
          },
        ];
    const before = await ExperimentLog.findOneAndUpdate(
      { _id: id, environment, revision: input.revision },
      {
        $set: input.entry,
        $inc: { revision: 1 },
        $push: {
          revisions: {
            $each: [
              ...initial,
              {
                revision: input.revision + 1,
                actor: req.user!.id,
                at: new Date(),
                entry: input.entry,
              },
            ],
          },
        },
      },
      { runValidators: true },
    );
    if (!before) {
      res.status(409).json({
        message: 'Registro alterado por outra pessoa ou não encontrado. Atualize a página.',
      });
      return;
    }
    await AuditLog.create({
      actor: req.user!.id,
      action: 'log.updated',
      environment,
      targetId: id,
      details: {
        before: logFields(before.toObject()),
        after: input.entry,
        revision: input.revision + 1,
      },
    });
    notify(environment);
    res.json({ ok: true });
  });
  router.get('/logs/:id/history', async (req, res) => {
    const id = idSchema.parse(req.params.id),
      environment = envOf(req);
    const log = await ExperimentLog.findOne({ _id: id, environment });
    if (log?.revisions.length) {
      res.json(
        log.revisions.map((r, i) => ({
          actor: r.actor,
          createdAt: r.at,
          action: i ? 'log.updated' : 'log.created',
          details: {
            revision: r.revision,
            before: i ? log.revisions[i - 1].entry : null,
            after: r.entry,
          },
        })),
      );
      return;
    }
    res.json(
      await AuditLog.find({
        environment,
        targetId: id,
        action: { $in: ['log.created', 'log.updated'] },
      })
        .sort({ createdAt: 1 })
        .lean(),
    );
  });
  router.post('/water/:id/measurement', csrf, operator, async (req: AuthRequest, res) => {
    const eventId = z.uuid().parse(req.params.id),
      environment = envOf(req);
    const input = z
      .object({
        volumeMl: z.number().positive().max(100000),
        notes: z.string().trim().min(5).max(1000),
        revision: z.number().int().min(0),
      })
      .strict()
      .parse(req.body);
    const before = await WaterConsumption.findOneAndUpdate(
      {
        eventId,
        environment,
        source: { $in: ['estimated', 'measured'] },
        revision: input.revision,
      },
      {
        $set: {
          volumeMl: input.volumeMl,
          notes: input.notes,
          source: 'measured',
          responsible: req.user!.name,
        },
        $inc: { revision: 1 },
      },
    );
    if (!before) {
      res
        .status(409)
        .json({ message: 'Estimativa não encontrada ou já alterada. Atualize os dados.' });
      return;
    }
    await AuditLog.create({
      actor: req.user!.id,
      action: 'water.measured',
      environment,
      targetId: eventId,
      details: { before: before.toObject(), after: input },
    });
    notify(environment);
    res.json({ ok: true });
  });
  router.get('/experiment', async (req, res) => {
    const environment = envOf(req);
    res.json({
      experiment: await Experiment.findOne({ environment }).lean(),
      gardens: await Garden.find({ environment }).sort({ gardenId: 1 }).lean(),
    });
  });
  router.post('/experiment', csrf, operator, async (req: AuthRequest, res) => {
    const input = z
      .object({
        name: z.string().trim().min(3).max(150),
        objective: z.string().max(2000),
        hypothesis: z.string().max(2000),
        methodology: z.string().max(3000),
        controlledVariables: z.array(z.string().max(200)).max(20),
        startedAt: z.iso.datetime(),
        gardens: z
          .array(
            z
              .object({
                gardenId: z.enum(['A', 'B']),
                species: z.string().min(2).max(150),
                dimensions: z.string().max(200),
                soilComposition: z.string().max(500),
                sunExposure: z.string().max(500),
                initialMoisture: z.number().min(0).max(100).nullable(),
              })
              .strict(),
          )
          .length(2),
      })
      .strict()
      .refine(
        (v) => new Set(v.gardens.map((g) => g.gardenId)).size === 2,
        'Registre as duas hortas.',
      )
      .parse(req.body);
    const environment = envOf(req),
      { gardens, ...experiment } = input;
    for (const g of gardens)
      await Garden.updateOne({ environment, gardenId: g.gardenId }, { $set: g });
    const before = await Experiment.findOneAndUpdate(
      { environment },
      { $set: experiment },
      { upsert: true },
    );
    await AuditLog.create({
      actor: req.user!.id,
      action: 'experiment.updated',
      environment,
      details: { before: before?.toObject(), after: input },
    });
    notify(environment);
    res.json({ ok: true });
  });
  router.get('/export/:kind', async (req, res) => {
    const environment = envOf(req),
      kind = z
        .enum(['readings', 'irrigations', 'water', 'comparison', 'logs'])
        .parse(req.params.kind);
    const { from, to } = z
      .object({ from: z.iso.datetime(), to: z.iso.datetime() })
      .parse(req.query);
    const start = new Date(from),
      end = new Date(to);
    if (start >= end || +end - +start > 90 * 86400000) {
      res.status(400).json({ message: 'Período inválido; máximo 90 dias.' });
      return;
    }
    const timeFilter = { $gte: start, $lte: end };
    const write = (row: unknown[]) => res.write(row.map(csvCell).join(',') + '\r\n');
    const readings = kind === 'readings' || kind === 'comparison';
    const filter = { environment, [readings ? 'measuredAt' : 'occurredAt']: timeFilter };
    // A bounded export protects both the server and scientific completeness; never silently truncate.
    const count = readings
      ? await SensorReading.countDocuments(filter)
      : kind === 'irrigations'
        ? await IrrigationEvent.countDocuments(filter)
        : kind === 'logs'
          ? await ExperimentLog.countDocuments(filter)
          : await WaterConsumption.countDocuments(filter);
    if (count > 100000) {
      res
        .status(413)
        .json({ message: 'Mais de 100.000 registros. Divida o período de exportação.' });
      return;
    }
    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="agrosense-${environment}-${kind}.csv"`,
    });
    res.write('\uFEFF');
    if (kind === 'readings') {
      write([
        'ambiente',
        'deviceId',
        'readingId',
        'medidoEmUTC',
        'ADC_A',
        'indiceRelativo_A',
        'ADC_B',
        'indiceRelativo_B',
        'bombaLigada',
        'estado',
        'tempoAcumulado_s',
        'falha',
      ]);
      for await (const r of SensorReading.find(filter).sort({ measuredAt: 1 }).cursor())
        write([
          environment,
          r.deviceId,
          r.readingId,
          r.measuredAt.toISOString(),
          r.a?.raw,
          r.a?.moisture,
          r.b?.raw,
          r.b?.moisture,
          r.pumpOn,
          r.state,
          r.runtimeSeconds,
          r.fault,
        ]);
    } else if (kind === 'irrigations') {
      write(['ambiente', 'eventId', 'dataUTC', 'horta', 'duracao_s', 'motivo', 'calibracao']);
      for await (const r of IrrigationEvent.find(filter).sort({ occurredAt: 1 }).cursor())
        write([
          environment,
          r.eventId,
          r.occurredAt?.toISOString(),
          r.garden,
          r.runtimeSeconds,
          r.reason,
          r.calibration,
        ]);
    } else if (kind === 'water') {
      write([
        'ambiente',
        'eventId',
        'dataUTC',
        'horta',
        'volume_mL',
        'origem',
        'finalidade',
        'responsavel',
        'observacoes',
      ]);
      for await (const r of WaterConsumption.find(filter).sort({ occurredAt: 1 }).cursor())
        write([
          environment,
          r.eventId,
          r.occurredAt.toISOString(),
          r.garden,
          r.volumeMl,
          r.source,
          r.purpose,
          r.responsible,
          r.notes,
        ]);
    } else if (kind === 'logs') {
      write([
        'ambiente',
        'dataUTC',
        'horta',
        'especie',
        'atividade',
        'responsavel',
        'germinacao',
        'plantasGerminadas',
        'altura_cm',
        'folhas',
        'condicao',
        'volumeInformativo_mL',
        'intervencao_min',
        'observacoes',
        'revisao',
      ]);
      for await (const r of ExperimentLog.find(filter).sort({ occurredAt: 1 }).cursor())
        write([
          environment,
          r.occurredAt.toISOString(),
          r.garden,
          r.species,
          r.activity,
          r.responsible,
          r.germinationObserved,
          r.germinatedCount,
          r.heightCm,
          r.leafCount,
          r.visualCondition,
          r.volumeMl,
          r.interventionMinutes,
          r.notes,
          r.revision,
        ]);
    } else {
      const rows = await SensorReading.find(filter).sort({ measuredAt: 1 }).lean();
      const data = JSON.parse(JSON.stringify(rows)) as Parameters<typeof moistureStats>[0];
      const water = await WaterConsumption.find({
        environment,
        occurredAt: timeFilter,
        purpose: { $ne: 'calibration' },
      }).lean();
      const irrigations = await IrrigationEvent.find({
        environment,
        occurredAt: timeFilter,
        calibration: false,
      }).lean();
      const totals = waterSummary(JSON.parse(JSON.stringify({ water, irrigations })));
      write(['ambiente', 'inicioUTC', 'fimUTC', 'indicador', 'hortaA', 'hortaB']);
      write([
        environment,
        from,
        to,
        'consumoRegistrado_mL',
        totals.aCount ? totals.a : null,
        totals.bCount ? totals.b : null,
      ]);
      write([environment, from, to, 'diferenca_percentual', totals.saving, '']);
      write([environment, from, to, 'acionamentosSemVolume', totals.unknownVolume, '']);
      write([
        environment,
        from,
        to,
        'irrigacoesRegistradas',
        totals.irrigationACount,
        totals.bCount,
      ]);
      const days = (+end - +start) / 86400000;
      write([
        environment,
        from,
        to,
        'consumoMedio_mL_dia',
        totals.aCount ? totals.a / days : null,
        totals.bCount ? totals.b / days : null,
      ]);
      const logs = await ExperimentLog.find({ environment, occurredAt: timeFilter })
        .select('garden interventionMinutes')
        .lean();
      write([
        environment,
        from,
        to,
        'intervencaoRegistrada_min',
        ...['A', 'B'].map((g) =>
          logs.filter((l) => l.garden === g).reduce((sum, l) => sum + l.interventionMinutes, 0),
        ),
      ]);
      for (const garden of ['a', 'b'] as const) {
        const stats = moistureStats(data, garden, 35, 55);
        // Only descriptive statistics independent of mutable thresholds belong in this CSV.
        for (const field of [
          'mean',
          'timeMean',
          'timeDeviation',
          'min',
          'max',
          'deviation',
          'range',
          'seconds',
          'gaps',
        ] as const)
          write([environment, from, to, `${garden}_${field}`, stats?.[field] ?? null, '']);
      }
    }
    res.end();
  });
  return router;
}
