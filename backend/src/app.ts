import { randomBytes, randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { allowedOrigins } from './origins';
import { createServer } from 'node:http';
import express, {
  type ErrorRequestHandler,
  type Request,
  type Response,
  type NextFunction,
} from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { Server } from 'socket.io';
import { z, ZodError } from 'zod';
import {
  commandSchema,
  configurationSchema,
  defaultConfiguration,
  deviceWaterSchema,
  environmentSchema,
  telemetrySchema,
  waterSchema,
  irrigationSchema,
  type Environment,
} from '../../shared/src/contracts';
import { authenticate, csrf, hashToken, operator, verifyPassword, type AuthRequest } from './auth';
import {
  AuditLog,
  Calibration,
  Device,
  DeviceCommandModel,
  ExperimentLog,
  IrrigationEvent,
  SensorReading,
  Session,
  SystemConfiguration,
  User,
  WaterConsumption,
} from './models';
import { createExperimentRouter, persistCalibration, validateFlow } from './experiments';

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function createApplication(options: { origin: string; production?: boolean }) {
  const origins = allowedOrigins(options.origin, options.production);
  const app = express();
  const httpServer = createServer(app);
  const io = new Server(httpServer, {
    path: '/api/socket.io',
    cors: { origin: origins, credentials: true },
    maxHttpBufferSize: 16384,
  });
  app.disable('x-powered-by');
  if (options.production) app.set('trust proxy', 1);
  app.use(helmet());
  app.use(
    cors({
      origin: origins,
      credentials: true,
      methods: ['GET', 'POST'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
    }),
  );
  app.use(express.json({ limit: '128kb', strict: true }));
  app.use(cookieParser());
  app.use('/api', (req, res, next) => {
    if (options.production && !req.secure && req.path !== '/health') {
      res.status(426).json({ message: 'HTTPS obrigatório.' });
      return;
    }
    next();
  });
  app.use(
    '/api',
    rateLimit({ windowMs: 60000, limit: 600, standardHeaders: 'draft-8', legacyHeaders: false }),
  );
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  // Only authenticated device routes are exempt from browser Origin checks.
  app.use('/api', (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.path.startsWith('/device/'))
      return next();
    if (!req.headers.origin || !origins.includes(req.headers.origin)) {
      res.status(403).json({ message: 'Origem não permitida.' });
      return;
    }
    next();
  });
  const audit = (actor: string, action: string, environment?: Environment, targetId?: string) =>
    AuditLog.create({ actor, action, environment, targetId });
  const notify = (environment: Environment) =>
    io.to(environment).emit('data:changed', { environment });
  const flowConfirmed = async (
    device: { deviceId: string; environment: Environment },
    flow: number,
  ) => {
    if (device.environment === 'simulation') return true;
    const calibration = await Calibration.findOne({ ...device, kind: 'flow' }).sort({
      calibratedAt: -1,
    });
    return Boolean(
      calibration?.flowMlPerSecond && Math.abs(calibration.flowMlPerSecond - flow) < 0.001,
    );
  };
  const envOf = (req: Request) => environmentSchema.parse(req.query.environment);
  const dateRange = (req: Request) => {
    const parsed = z.object({ from: z.iso.datetime(), to: z.iso.datetime() }).parse(req.query);
    const from = new Date(parsed.from),
      to = new Date(parsed.to);
    if (from >= to || to.getTime() - from.getTime() > 90 * 86400000)
      throw new HttpError(400, 'Escolha um período de até 90 dias.');
    return { from, to };
  };
  const expiry = async (deviceId?: string) =>
    DeviceCommandModel.updateMany(
      {
        ...(deviceId ? { deviceId } : {}),
        status: 'pending',
        expiresAt: { $lte: new Date() },
      },
      { $set: { status: 'expired', message: 'O dispositivo não confirmou dentro do prazo.' } },
    );

  app.get('/api/health', (_req, res) =>
    res.status(mongoose.connection.readyState === 1 ? 200 : 503).json({
      status: mongoose.connection.readyState === 1 ? 'ok' : 'database_unavailable',
      version: '0.2.0',
    }),
  );
  const loginLimit = rateLimit({
    windowMs: 15 * 60000,
    limit: 15,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  });
  app.post('/api/auth/login', loginLimit, async (req, res) => {
    const input = z
      .object({ email: z.email().max(254), password: z.string().min(1).max(256) })
      .strict()
      .parse(req.body);
    const user = await User.findOne({ email: input.email.toLowerCase(), active: true }).select(
      '+passwordHash',
    );
    const valid = await verifyPassword(
      input.password,
      user?.passwordHash ?? 'unknown:' + '00'.repeat(64),
    );
    const locked = user?.lockedUntil && user.lockedUntil > new Date();
    if (!user || !valid || locked) {
      if (user && !locked) {
        user.failedLogins = (user.failedLogins ?? 0) + 1;
        if (user.failedLogins >= 5) {
          user.lockedUntil = new Date(Date.now() + 15 * 60000);
          user.failedLogins = 0;
        }
        await user.save();
      }
      await audit(user?.id ?? 'anonymous', 'auth.login_denied');
      throw new HttpError(401, 'Credenciais inválidas ou acesso temporariamente bloqueado.');
    }
    user.failedLogins = 0;
    user.lockedUntil = undefined;
    await user.save();
    const token = randomBytes(32).toString('base64url');
    const session = await Session.create({
      tokenHash: hashToken(token),
      csrfToken: randomBytes(32).toString('hex'),
      userId: user._id,
      expiresAt: new Date(Date.now() + 8 * 3600000),
    });
    res.cookie('agrosense_session', token, {
      httpOnly: true,
      secure: Boolean(options.production),
      sameSite: 'strict',
      maxAge: 8 * 3600000,
      path: '/api',
    });
    await audit(user.id, 'auth.login');
    res.json({
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
      csrfToken: session.csrfToken,
    });
  });
  app.get('/api/auth/me', authenticate, (req: AuthRequest, res) =>
    res.json({ user: req.user, csrfToken: req.session!.csrfToken }),
  );
  app.post('/api/auth/logout', authenticate, csrf, async (req: AuthRequest, res) => {
    await Session.deleteOne({ _id: req.session!.id });
    res.clearCookie('agrosense_session', {
      path: '/api',
      httpOnly: true,
      secure: Boolean(options.production),
      sameSite: 'strict',
    });
    io.in(`user:${req.user!.id}`).disconnectSockets(true);
    res.json({ ok: true });
  });

  const deviceAuth = async (req: AuthRequest, _res: Response, next: NextFunction) => {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ') || header.length > 160)
      throw new HttpError(401, 'Dispositivo não autenticado.');
    const device = await Device.findOne({ keyHash: hashToken(header.slice(7)), enabled: true });
    if (!device) throw new HttpError(401, 'Dispositivo não autenticado.');
    req.device = { deviceId: device.deviceId, environment: device.environment as Environment };
    next();
  };
  app.post('/api/device/telemetry', deviceAuth, async (req: AuthRequest, res) => {
    const input = z
      .object({ readings: z.array(telemetrySchema).min(1).max(100) })
      .strict()
      .parse(req.body);
    const now = Date.now();
    if (
      input.readings.some(
        (r) =>
          Date.parse(r.measuredAt) > now + 30000 || Date.parse(r.measuredAt) < now - 90 * 86400000,
      )
    )
      throw new HttpError(400, 'Data de leitura fora da janela aceita.');
    const device = req.device!;
    // Every query uses server-controlled scalar keys; the client cannot select the environment.
    const result = await SensorReading.bulkWrite(
      input.readings.map((reading) => ({
        updateOne: {
          filter: { deviceId: device.deviceId, readingId: reading.readingId },
          update: {
            $setOnInsert: { ...reading, ...device, measuredAt: new Date(reading.measuredAt) },
          },
          upsert: true,
        },
      })),
      { ordered: true },
    );
    const latest = [...input.readings].sort((a, b) => b.measuredAt.localeCompare(a.measuredAt))[0];
    await Device.updateOne(
      { deviceId: device.deviceId },
      { $set: { lastSeenAt: new Date(), firmwareVersion: latest.firmwareVersion } },
    );
    notify(device.environment);
    res.json({
      accepted: result.upsertedCount,
      duplicates: input.readings.length - result.upsertedCount,
    });
  });
  app.post('/api/device/water', deviceAuth, async (req: AuthRequest, res) => {
    const input = deviceWaterSchema.parse(req.body);
    if (!(await flowConfirmed(req.device!, input.flowMlPerSecond)))
      throw new HttpError(409, 'Vazão ainda não confirmada para este dispositivo.');
    if (Math.abs(Date.parse(input.occurredAt) - Date.now()) > 90 * 86400000)
      throw new HttpError(400, 'Data fora da janela aceita.');
    const device = req.device!;
    await WaterConsumption.updateOne(
      { environment: device.environment, eventId: input.eventId },
      {
        $setOnInsert: {
          eventId: input.eventId,
          volumeMl: input.volumeMl,
          runtimeSeconds: input.runtimeSeconds,
          flowMlPerSecond: input.flowMlPerSecond,
          occurredAt: input.occurredAt,
          ...device,
          garden: 'A',
          source: 'estimated',
          responsible: device.deviceId,
          notes:
            device.environment === 'simulation'
              ? 'Vazão de demonstração simulada: não é calibração física.'
              : 'Estimativa por vazão calibrada.',
        },
      },
      { upsert: true },
    );
    await IrrigationEvent.updateOne(
      { environment: device.environment, eventId: input.eventId },
      {
        $setOnInsert: {
          eventId: input.eventId,
          ...device,
          garden: 'A',
          occurredAt: input.occurredAt,
          runtimeSeconds: input.runtimeSeconds,
          reason: input.reason,
        },
      },
      { upsert: true },
    );
    notify(device.environment);
    res.json({ ok: true });
  });
  app.post('/api/device/irrigations', deviceAuth, async (req: AuthRequest, res) => {
    const input = irrigationSchema.parse(req.body),
      device = req.device!;
    if (
      input.occurredAt !== null &&
      (Date.parse(input.occurredAt) > Date.now() + 30000 ||
        Date.parse(input.occurredAt) < Date.now() - 90 * 86400000)
    )
      throw new HttpError(400, 'Data do evento inválida.');
    await IrrigationEvent.updateOne(
      { environment: device.environment, eventId: input.eventId },
      {
        $setOnInsert: {
          eventId: input.eventId,
          ...device,
          garden: 'A',
          occurredAt: input.occurredAt,
          runtimeSeconds: input.runtimeSeconds,
          reason: input.reason,
          calibration: input.calibration,
          flowMlPerSecond: input.flowMlPerSecond,
        },
      },
      { upsert: true },
    );
    const estimateAvailable =
      input.occurredAt !== null &&
      input.flowMlPerSecond !== null &&
      (await flowConfirmed(device, input.flowMlPerSecond));
    if (estimateAvailable)
      await WaterConsumption.updateOne(
        { environment: device.environment, eventId: input.eventId },
        {
          $setOnInsert: {
            eventId: input.eventId,
            ...device,
            garden: 'A',
            occurredAt: input.occurredAt,
            runtimeSeconds: input.runtimeSeconds,
            flowMlPerSecond: input.flowMlPerSecond,
            volumeMl: input.runtimeSeconds * input.flowMlPerSecond!,
            source: 'estimated',
            responsible: device.deviceId,
            purpose: input.calibration ? 'calibration' : 'experiment',
            notes:
              device.environment === 'simulation'
                ? 'Estimativa simulada.'
                : 'Vazão calibrada × tempo confirmado.',
          },
        },
        { upsert: true },
      );
    notify(device.environment);
    res.json({ ok: true });
  });
  app.get('/api/device/commands', deviceAuth, async (req: AuthRequest, res) => {
    await expiry(req.device!.deviceId);
    const commands = await DeviceCommandModel.find({
      deviceId: req.device!.deviceId,
      status: 'pending',
      expiresAt: { $gt: new Date() },
    })
      .sort({ createdAt: 1 })
      .limit(10)
      .lean();
    res.json(commands);
  });
  app.get('/api/device/configuration', deviceAuth, async (req: AuthRequest, res) => {
    const config = await SystemConfiguration.findOne({
      environment: req.device!.environment,
    }).lean();
    const calibrations = await Calibration.find({
      environment: req.device!.environment,
      deviceId: req.device!.deviceId,
    })
      .sort({ calibratedAt: -1 })
      .limit(50)
      .lean();
    res.json({ ...(config ?? defaultConfiguration), calibrations });
  });
  app.post('/api/device/commands/:id/ack', deviceAuth, async (req: AuthRequest, res) => {
    const commandId = z.uuid().parse(req.params.id);
    const input = z
      .object({ status: z.enum(['accepted', 'rejected']), message: z.string().max(200) })
      .strict()
      .parse(req.body);
    const command = await DeviceCommandModel.findOneAndUpdate(
      {
        commandId,
        deviceId: req.device!.deviceId,
        status: 'pending',
        expiresAt: { $gt: new Date() },
      },
      { $set: { ...input, acknowledgedAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (!command) throw new HttpError(409, 'Comando expirado ou já confirmado.');
    if (input.status === 'accepted' && command.type === 'CONFIG') {
      const config = configurationSchema.parse(command.payload);
      await SystemConfiguration.updateOne(
        { environment: req.device!.environment },
        { $set: config },
        { upsert: true },
      );
    }
    if (input.status === 'accepted' && command.type.startsWith('CALIBRATE_'))
      await persistCalibration(command);
    await audit(
      req.device!.deviceId,
      `command.${input.status}`,
      req.device!.environment,
      commandId,
    );
    notify(req.device!.environment);
    res.json({ ok: true });
  });

  app.use('/api/data', authenticate);
  app.get('/api/data/snapshot', async (req, res) => {
    const environment = envOf(req),
      { from, to } = dateRange(req);
    await expiry();
    const filter = { environment, measuredAt: { $gte: from, $lte: to } };
    const [
      readings,
      count,
      latest,
      water,
      waterCount,
      device,
      commands,
      configuration,
      calibrations,
      irrigations,
      logs,
    ] = await Promise.all([
      SensorReading.find(filter).sort({ measuredAt: -1 }).limit(5000).lean(),
      SensorReading.countDocuments(filter),
      SensorReading.findOne({ environment }).sort({ measuredAt: -1 }).lean(),
      WaterConsumption.find({ environment, occurredAt: { $gte: from, $lte: to } })
        .sort({ occurredAt: -1 })
        .limit(5000)
        .lean(),
      WaterConsumption.countDocuments({ environment, occurredAt: { $gte: from, $lte: to } }),
      Device.findOne({ environment, enabled: true })
        .select('deviceId lastSeenAt firmwareVersion controlsEnabled')
        .lean(),
      DeviceCommandModel.find({ environment })
        .sort({ createdAt: -1 })
        .limit(20)
        .select('-requestedBy')
        .lean(),
      SystemConfiguration.findOne({ environment }).lean(),
      Calibration.find({ environment }).sort({ calibratedAt: -1 }).limit(50).lean(),
      IrrigationEvent.find({ environment, occurredAt: { $gte: from, $lte: to } })
        .sort({ occurredAt: -1 })
        .limit(5000)
        .lean(),
      ExperimentLog.find({ environment, occurredAt: { $gte: from, $lte: to } })
        .select('-revisions')
        .sort({ occurredAt: -1 })
        .limit(500)
        .lean(),
    ]);
    res.json({
      environment,
      readings: readings.reverse(),
      count,
      waterCount,
      truncated:
        count > 5000 || waterCount > 5000 || irrigations.length >= 5000 || logs.length >= 500,
      latest,
      water,
      device,
      commands,
      configuration: configuration ?? defaultConfiguration,
      unplacedCount: await IrrigationEvent.countDocuments({ environment, occurredAt: null }),
      calibrations,
      irrigations,
      logs,
      window: { from: from.toISOString(), to: to.toISOString() },
    });
  });
  app.post('/api/data/commands', csrf, operator, async (req: AuthRequest, res) => {
    const environment = envOf(req);
    const input = commandSchema.parse(req.body);
    if (
      input.type === 'START_DEMO' &&
      input.payload.historyHours > 0 &&
      (await SensorReading.exists({ environment }))
    )
      throw new HttpError(
        409,
        'Já existem leituras. Inicie sem criar histórico para preservar a série.',
      );
    const device = await Device.findOne({ environment, enabled: true });
    if (!device) throw new HttpError(409, 'Dispositivo não provisionado. Consulte a documentação.');
    if (environment === 'real') {
      if (['START_DEMO', 'DISCONNECT', 'SENSOR_FAILURE', 'MANUAL_B'].includes(input.type))
        throw new HttpError(409, 'Cenário exclusivo da simulação.');
      if (
        !device.controlsEnabled &&
        input.type !== 'STOP' &&
        input.type !== 'CALIBRATE_SENSOR' &&
        input.type !== 'CALIBRATE_FLOW' &&
        !(input.type === 'CONFIG' && !input.payload.automatic)
      )
        throw new HttpError(409, 'Controle bloqueado até a validação física documentada.');
    }
    try {
      await validateFlow(input, device.deviceId, environment);
    } catch (e) {
      throw new HttpError(400, e instanceof Error ? e.message : 'Ensaio inválido.');
    }
    const pendingCount = await DeviceCommandModel.countDocuments({
      deviceId: device.deviceId,
      status: 'pending',
      expiresAt: { $gt: new Date() },
    });
    if (pendingCount >= 5) throw new HttpError(429, 'Aguarde os comandos pendentes.');
    const command = await DeviceCommandModel.create({
      ...input,
      commandId: randomUUID(),
      environment,
      deviceId: device.deviceId,
      requestedBy: req.user!.id,
      expiresAt: new Date(Date.now() + 15000),
    });
    await audit(req.user!.id, 'command.requested', environment, command.commandId);
    notify(environment);
    res.status(202).json(command);
  });
  app.post('/api/data/water', csrf, operator, async (req: AuthRequest, res) => {
    const environment = envOf(req),
      input = waterSchema.parse(req.body);
    if (Date.parse(input.occurredAt) > Date.now() + 30000)
      throw new HttpError(400, 'O registro não pode estar no futuro.');
    const result = await WaterConsumption.updateOne(
      { environment, eventId: input.eventId },
      { $setOnInsert: { ...input, environment, source: 'manual' } },
      { upsert: true, runValidators: true },
    );
    if (result.upsertedCount)
      await audit(req.user!.id, 'water.created', environment, input.eventId);
    notify(environment);
    res
      .status(result.upsertedCount ? 201 : 200)
      .json({ ok: true, duplicate: !result.upsertedCount });
  });
  app.use('/api/data', createExperimentRouter(notify));
  app.get('/api/data/audit', async (req: AuthRequest, res) => {
    if (req.user!.role !== 'admin') throw new HttpError(403, 'Apenas administradores.');
    res.json(
      await AuditLog.find({ environment: envOf(req) })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
    );
  });
  app.use((_req, res) => res.status(404).json({ message: 'Rota não encontrada.' }));
  const errors: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    void _next; // Express identifies error middleware by its four-argument signature.
    if (error instanceof ZodError) {
      res
        .status(400)
        .json({ message: error.issues.map((i) => i.message).join(' '), code: 'VALIDATION_ERROR' });
      return;
    }
    if (error instanceof HttpError) {
      res.status(error.status).json({ message: error.message });
      return;
    }
    if (
      error &&
      typeof error === 'object' &&
      'type' in error &&
      error.type === 'entity.too.large'
    ) {
      res.status(413).json({ message: 'Requisição muito grande.' });
      return;
    }
    if (error instanceof SyntaxError) {
      res.status(400).json({ message: 'JSON inválido.' });
      return;
    }
    // Never log request bodies, headers, database URIs or driver errors (can contain secrets).
    console.error('Falha interna na API. Consulte o diagnóstico do serviço.');
    res.status(500).json({ message: 'Não foi possível concluir a operação.' });
  };
  app.use(errors);

  io.engine.use(cookieParser());
  io.use(async (socket, next) => {
    try {
      const headers = socket.handshake.headers;
      // Same-origin polling GETs omit Origin. Validate Fetch Metadata + Referer instead;
      // cross-origin WebSocket/polling must still carry the exact allowed Origin.
      const sameOriginPolling =
        !headers.origin &&
        headers['sec-fetch-site'] === 'same-origin' &&
        typeof headers.referer === 'string' &&
        origins.some((origin) => headers.referer!.startsWith(`${origin}/`));
      if ((!headers.origin || !origins.includes(headers.origin)) && !sameOriginPolling)
        return next(new Error('Origem inválida.'));
      const request = socket.request as AuthRequest;
      const token = request.cookies?.agrosense_session as unknown;
      if (typeof token !== 'string') return next(new Error('Autenticação necessária.'));
      const session = await Session.findOne({
        tokenHash: hashToken(token),
        expiresAt: { $gt: new Date() },
      });
      if (!session || !(await User.exists({ _id: session.userId, active: true })))
        return next(new Error('Sessão expirada.'));
      socket.data.expiresAt = session.expiresAt.getTime();
      await socket.join(`user:${session.userId.toString()}`);
      next();
    } catch {
      next(new Error('Conexão indisponível.'));
    }
  });
  io.on('connection', (socket) => {
    socket.on('subscribe', (environment: unknown) => {
      const parsed = environmentSchema.safeParse(environment);
      if (Date.now() >= socket.data.expiresAt) {
        socket.disconnect(true);
        return;
      }
      if (!parsed.success) return;
      void socket.leave('simulation');
      void socket.leave('real');
      void socket.join(parsed.data);
    });
    const timer = setTimeout(
      () => socket.disconnect(true),
      Math.max(0, socket.data.expiresAt - Date.now()),
    );
    socket.on('disconnect', () => clearTimeout(timer));
  });
  return { app, httpServer, io };
}
