import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { randomBytes, randomUUID } from 'node:crypto';
import { io as connectSocket } from 'socket.io-client';
import { createApplication } from '../backend/src/app';
import { hashPassword, hashToken } from '../backend/src/auth';
import {
  AuditLog,
  Calibration,
  Device,
  DeviceCommandModel,
  IrrigationEvent,
  SensorReading,
  Session,
  User,
  WaterConsumption,
} from '../backend/src/models';
import { defaultConfiguration } from '../shared/src/contracts';

const origin = 'http://localhost:5173';
const service = createApplication({ origin });
const app = service.app;
const key = randomBytes(32).toString('base64url');
const password = randomBytes(24).toString('base64url');
let mongo: MongoMemoryServer,
  cookie: string,
  csrf: string,
  visitorCookie: string,
  visitorCsrf: string,
  socketUrl: string;
const range = () =>
  `environment=simulation&from=${new Date(Date.now() - 86400000).toISOString()}&to=${new Date(Date.now() + 1000).toISOString()}`;
const reading = () => ({
  readingId: randomUUID(),
  measuredAt: new Date().toISOString(),
  a: { raw: 2200, moisture: 50 },
  b: { raw: 2400, moisture: 40 },
  pumpOn: false,
  state: 'IDLE',
  runtimeSeconds: 0,
  firmwareVersion: 'simulator-test',
  fault: null,
});
const write = (route: string) =>
  request(app).post(route).set('Origin', origin).set('Cookie', cookie).set('X-CSRF-Token', csrf);

beforeAll(async () => {
  mongo = await MongoMemoryServer.create({
    binary: { version: '8.2.6' },
    instance: { storageEngine: 'wiredTiger' },
  });
  await mongoose.connect(mongo.getUri());
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  await User.create({
    email: 'admin@test.local',
    name: 'Teste Admin',
    role: 'admin',
    passwordHash: await hashPassword(password),
  });
  await User.create({
    email: 'visitor@test.local',
    name: 'Teste Visitante',
    role: 'visitor',
    passwordHash: await hashPassword(password),
  });
  await Device.create({
    deviceId: 'test-simulator',
    environment: 'simulation',
    keyHash: hashToken(key),
  });
  const login = await request(app)
    .post('/api/auth/login')
    .set('Origin', origin)
    .send({ email: 'admin@test.local', password });
  expect(login.status).toBe(200);
  cookie = login.headers['set-cookie'][0].split(';')[0];
  csrf = login.body.csrfToken;
  const visitor = await request(app)
    .post('/api/auth/login')
    .set('Origin', origin)
    .send({ email: 'visitor@test.local', password });
  visitorCookie = visitor.headers['set-cookie'][0].split(';')[0];
  visitorCsrf = visitor.body.csrfToken;
  await new Promise<void>((resolve) => service.httpServer.listen(0, '127.0.0.1', resolve));
  const address = service.httpServer.address();
  socketUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
});
beforeEach(async () => {
  await Promise.all([
    SensorReading.deleteMany({}),
    WaterConsumption.deleteMany({}),
    DeviceCommandModel.deleteMany({}),
    IrrigationEvent.deleteMany({}),
    Calibration.deleteMany({}),
  ]);
});
afterAll(async () => {
  await new Promise<void>((resolve) => service.io.close(() => resolve()));
  await mongoose.disconnect();
  await mongo?.stop();
});

describe('API autenticada e isolamento', () => {
  it('preserva revisões do diário mesmo se a auditoria central ficar indisponível', async () => {
    const entry = {
      occurredAt: new Date().toISOString(),
      garden: 'B',
      responsible: 'Equipe teste',
      species: 'coentro',
      activity: 'Teste de indisponibilidade',
      germinationObserved: false,
      germinatedCount: null,
      heightCm: null,
      leafCount: null,
      visualCondition: '',
      volumeMl: null,
      interventionMinutes: 1,
      notes: 'Versão inicial',
    };
    const created = await write('/api/data/logs?environment=simulation').send(entry);
    expect(created.status).toBe(201);
    const failing = vi
      .spyOn(AuditLog, 'create')
      .mockImplementationOnce(() => Promise.reject(new Error('Falha simulada de auditoria')));
    try {
      const edited = await write(`/api/data/logs/${created.body._id}?environment=simulation`).send({
        revision: 0,
        entry: { ...entry, notes: 'Versão preservada' },
      });
      expect(edited.status).toBe(500);
    } finally {
      failing.mockRestore();
    }
    const history = await request(app)
      .get(`/api/data/logs/${created.body._id}/history?environment=simulation`)
      .set('Cookie', cookie);
    expect(history.body).toHaveLength(2);
    expect(history.body[0].details.after.notes).toBe('Versão inicial');
    expect(history.body[1].details.after.notes).toBe('Versão preservada');
  });
  it('preserva eventos sem UTC e exclui-os da comparação temporal sem volume zero', async () => {
    const result = await request(app)
      .post('/api/device/irrigations')
      .set('Authorization', `Bearer ${key}`)
      .send({
        eventId: randomUUID(),
        occurredAt: null,
        runtimeSeconds: 3,
        flowMlPerSecond: 8,
        reason: 'automatic',
        calibration: false,
      });
    expect(result.status).toBe(200);
    expect(await IrrigationEvent.countDocuments({ occurredAt: null })).toBe(1);
    expect(await WaterConsumption.countDocuments()).toBe(0);
    const snapshot = await request(app).get(`/api/data/snapshot?${range()}`).set('Cookie', cookie);
    expect(snapshot.body.unplacedCount).toBe(1);
    expect(snapshot.body.irrigations).toHaveLength(0);
  });
  it('não aceita estimativa real sem calibração confirmada', async () => {
    const deviceKey = randomBytes(32).toString('base64url');
    const deviceId = `real-${randomUUID()}`;
    await Device.create({ deviceId, environment: 'real', keyHash: hashToken(deviceKey) });
    try {
      const payload = {
        eventId: randomUUID(),
        occurredAt: new Date().toISOString(),
        runtimeSeconds: 3,
        flowMlPerSecond: 8,
        reason: 'automatic',
        calibration: false,
      };
      expect(
        (
          await request(app)
            .post('/api/device/irrigations')
            .set('Authorization', `Bearer ${deviceKey}`)
            .send(payload)
        ).status,
      ).toBe(200);
      expect(await IrrigationEvent.countDocuments({ environment: 'real' })).toBe(1);
      expect(await WaterConsumption.countDocuments({ environment: 'real' })).toBe(0);
      expect(
        (
          await request(app)
            .post('/api/device/water')
            .set('Authorization', `Bearer ${deviceKey}`)
            .send({
              eventId: randomUUID(),
              occurredAt: new Date().toISOString(),
              runtimeSeconds: 3,
              flowMlPerSecond: 8,
              volumeMl: 24,
              reason: 'automatic',
            })
        ).status,
      ).toBe(409);
    } finally {
      await Device.deleteOne({ deviceId });
    }
  });
  it('calibra sensores somente após ACK e valida referências', async () => {
    const invalid = await write('/api/data/commands?environment=simulation').send({
      type: 'CALIBRATE_SENSOR',
      payload: { garden: 'A', dry: 2000, wet: 2010, conditions: 'Substrato de teste' },
    });
    expect(invalid.status).toBe(400);
    const cmd = await write('/api/data/commands?environment=simulation').send({
      type: 'CALIBRATE_SENSOR',
      payload: { garden: 'B', dry: 3100, wet: 1100, conditions: 'Calibração sintética de teste' },
    });
    expect(cmd.status).toBe(202);
    expect(await Calibration.countDocuments()).toBe(0);
    expect(
      (
        await request(app)
          .post(`/api/device/commands/${cmd.body.commandId}/ack`)
          .set('Authorization', `Bearer ${key}`)
          .send({ status: 'accepted', message: 'Aplicado' })
      ).status,
    ).toBe(200);
    expect((await Calibration.findOne())?.garden).toBe('B');
  });
  it('registra duração sem fabricar volume quando a vazão está ausente', async () => {
    const input = {
      eventId: randomUUID(),
      occurredAt: new Date().toISOString(),
      runtimeSeconds: 3,
      flowMlPerSecond: null,
      reason: 'manual',
      calibration: true,
    };
    const result = await request(app)
      .post('/api/device/irrigations')
      .set('Authorization', `Bearer ${key}`)
      .send(input);
    expect(result.status).toBe(200);
    expect(await IrrigationEvent.countDocuments()).toBe(1);
    expect(await WaterConsumption.countDocuments()).toBe(0);
  });
  it('verifica ensaios reais do dispositivo, calcula média e evita dupla contagem da calibração', async () => {
    const trials = [
      { eventId: randomUUID(), runtimeSeconds: 3, volumeMl: 24 },
      { eventId: randomUUID(), runtimeSeconds: 4, volumeMl: 36 },
    ];
    for (const trial of trials)
      expect(
        (
          await request(app)
            .post('/api/device/irrigations')
            .set('Authorization', `Bearer ${key}`)
            .send({
              eventId: trial.eventId,
              runtimeSeconds: trial.runtimeSeconds,
              occurredAt: new Date().toISOString(),
              flowMlPerSecond: null,
              reason: 'manual',
              calibration: true,
            })
        ).status,
      ).toBe(200);
    const payload = {
      flowMlPerSecond: 8.5,
      conditions: 'Mesmo circuito hidráulico de teste',
      trials,
    };
    expect(
      (
        await write('/api/data/commands?environment=simulation').send({
          type: 'CALIBRATE_FLOW',
          payload: { ...payload, flowMlPerSecond: 12 },
        })
      ).status,
    ).toBe(400);
    const cmd = await write('/api/data/commands?environment=simulation').send({
      type: 'CALIBRATE_FLOW',
      payload,
    });
    expect(cmd.status).toBe(202);
    expect(
      (
        await request(app)
          .post(`/api/device/commands/${cmd.body.commandId}/ack`)
          .set('Authorization', `Bearer ${key}`)
          .send({ status: 'accepted', message: 'Média aplicada' })
      ).status,
    ).toBe(200);
    expect((await Calibration.findOne({ kind: 'flow' }))?.flowMlPerSecond).toBe(8.5);
    expect(await WaterConsumption.countDocuments({ purpose: 'calibration' })).toBe(2);
    expect(await WaterConsumption.countDocuments({ purpose: 'experiment' })).toBe(0);
  });
  it('substitui estimativa por medição no mesmo evento com revisão e auditoria', async () => {
    const eventId = randomUUID();
    await request(app).post('/api/device/water').set('Authorization', `Bearer ${key}`).send({
      eventId,
      volumeMl: 24,
      runtimeSeconds: 3,
      flowMlPerSecond: 8,
      occurredAt: new Date().toISOString(),
      reason: 'manual',
    });
    expect(
      (
        await write(`/api/data/water/${eventId}/measurement?environment=simulation`).send({
          volumeMl: 26,
          notes: 'Medição sintética de teste',
          revision: 0,
        })
      ).status,
    ).toBe(200);
    expect(await WaterConsumption.countDocuments()).toBe(1);
    expect((await WaterConsumption.findOne())?.volumeMl).toBe(26);
    expect(
      (
        await write(`/api/data/water/${eventId}/measurement?environment=simulation`).send({
          volumeMl: 28,
          notes: 'Revisão desatualizada',
          revision: 0,
        })
      ).status,
    ).toBe(409);
    expect(await AuditLog.exists({ action: 'water.measured', targetId: eventId })).toBeTruthy();
  });
  it('diário distingue espécies, preserva edição e recusa conflito ou visitante', async () => {
    const entry = {
      occurredAt: new Date().toISOString(),
      garden: 'A',
      responsible: 'Equipe de teste',
      species: 'coentro',
      activity: 'Observação de teste',
      germinationObserved: false,
      germinatedCount: 0,
      heightCm: null,
      leafCount: null,
      visualCondition: 'Sem observação física',
      volumeMl: null,
      interventionMinutes: 2,
      notes: 'Registro sintético',
    };
    const created = await write('/api/data/logs?environment=simulation').send(entry);
    expect(created.status).toBe(201);
    const route = `/api/data/logs/${created.body._id}?environment=simulation`;
    expect(
      (await write(route).send({ revision: 0, entry: { ...entry, notes: 'Anotação corrigida' } }))
        .status,
    ).toBe(200);
    expect((await write(route).send({ revision: 0, entry })).status).toBe(409);
    const history = await request(app)
      .get(`/api/data/logs/${created.body._id}/history?environment=simulation`)
      .set('Cookie', cookie);
    expect(history.body).toHaveLength(2);
    expect(history.body[1].details.before.notes).toBe('Registro sintético');
    expect(
      (
        await request(app)
          .get('/api/data/logs?environment=simulation&species=rúcula')
          .set('Cookie', cookie)
      ).body,
    ).toHaveLength(0);
    expect(
      (
        await request(app)
          .post('/api/data/logs?environment=simulation')
          .set('Origin', origin)
          .set('Cookie', visitorCookie)
          .set('X-CSRF-Token', visitorCsrf)
          .send(entry)
      ).status,
    ).toBe(403);
  });
  it('CSV usa dados persistidos, ambiente explícito e neutraliza fórmulas', async () => {
    await write('/api/data/water?environment=simulation').send({
      eventId: randomUUID(),
      garden: 'B',
      volumeMl: 250,
      occurredAt: new Date().toISOString(),
      responsible: 'Equipe teste',
      notes: '=COMANDO()',
    });
    const output = await request(app)
      .get(`/api/data/export/water?${range()}`)
      .set('Cookie', cookie);
    expect(output.status).toBe(200);
    expect(output.headers['content-type']).toContain('text/csv');
    expect(output.text).toContain('simulation');
    expect(output.text).toContain("'=COMANDO()");
    const real = await request(app)
      .get(`/api/data/export/water?${range().replace('simulation', 'real')}`)
      .set('Cookie', cookie);
    expect(real.text).not.toContain('250');
    expect((await request(app).get(`/api/data/export/water?${range()}`)).status).toBe(401);
  });
  it('aceita polling do mesmo site com Fetch Metadata e mantém rejeição de origens desconhecidas', async () => {
    const socket = connectSocket(socketUrl, {
      path: '/api/socket.io',
      transports: ['polling'],
      extraHeaders: { Cookie: cookie, Referer: `${origin}/`, 'Sec-Fetch-Site': 'same-origin' },
      reconnection: false,
    });
    await new Promise<void>((resolve, reject) => {
      socket.on('connect', resolve);
      socket.on('connect_error', reject);
    });
    expect(socket.connected).toBe(true);
    socket.disconnect();
    const denied = connectSocket(socketUrl, {
      path: '/api/socket.io',
      transports: ['websocket'],
      extraHeaders: { Cookie: cookie, Origin: 'https://evil.test' },
      reconnection: false,
    });
    const message = await new Promise<string>((resolve) =>
      denied.on('connect_error', (e) => resolve(e.message)),
    );
    expect(message).toContain('Origem');
    denied.disconnect();
  });
  it('exige login e emite cookie HttpOnly/SameSite, sem expor hashes', async () => {
    expect((await request(app).get(`/api/data/snapshot?${range()}`)).status).toBe(401);
    const me = await request(app).get('/api/auth/me').set('Cookie', cookie);
    expect(me.status).toBe(200);
    expect(me.body.user.role).toBe('admin');
    expect(me.body.user.passwordHash).toBeUndefined();
    const login = await request(app)
      .post('/api/auth/login')
      .set('Origin', origin)
      .send({ email: 'admin@test.local', password });
    expect(login.headers['set-cookie'][0]).toContain('HttpOnly');
    expect(login.headers['set-cookie'][0]).toContain('SameSite=Strict');
  });
  it('rejeita senha incorreta, objetos NoSQL e campos extras', async () => {
    expect(
      (
        await request(app)
          .post('/api/auth/login')
          .set('Origin', origin)
          .send({ email: 'admin@test.local', password: 'incorreta' })
      ).status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .post('/api/auth/login')
          .set('Origin', origin)
          .send({ email: { $ne: null }, password })
      ).status,
    ).toBe(400);
    expect(
      (await write('/api/data/water?environment=simulation').send({ $where: 'return true' }))
        .status,
    ).toBe(400);
  });
  it('rejeita origem desconhecida e CSRF ausente', async () => {
    expect(
      (await request(app).post('/api/auth/login').set('Origin', 'https://evil.test').send({}))
        .status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/data/water?environment=simulation')
          .set('Origin', origin)
          .set('Cookie', cookie)
          .send({})
      ).status,
    ).toBe(403);
  });
  it('visitante lê e não cria registros nem com CSRF válido', async () => {
    expect(
      (await request(app).get(`/api/data/snapshot?${range()}`).set('Cookie', visitorCookie)).status,
    ).toBe(200);
    const result = await request(app)
      .post('/api/data/commands?environment=simulation')
      .set('Origin', origin)
      .set('Cookie', visitorCookie)
      .set('X-CSRF-Token', visitorCsrf)
      .send({ type: 'STOP', payload: {} });
    expect(result.status).toBe(403);
  });
  it('autentica o dispositivo e deduplica leituras após reconexão', async () => {
    const payload = { readings: [reading()] };
    expect((await request(app).post('/api/device/telemetry').send(payload)).status).toBe(401);
    const first = await request(app)
      .post('/api/device/telemetry')
      .set('Authorization', `Bearer ${key}`)
      .send(payload);
    const retry = await request(app)
      .post('/api/device/telemetry')
      .set('Authorization', `Bearer ${key}`)
      .send(payload);
    expect(first.body.accepted).toBe(1);
    expect(retry.body.duplicates).toBe(1);
    expect(await SensorReading.countDocuments()).toBe(1);
  });
  it('valida data, ADC e estado da bomba, sem aceitar ambiente do cliente', async () => {
    const invalid = [
      { ...reading(), measuredAt: new Date(Date.now() + 600000).toISOString() },
      { ...reading(), a: { raw: 5000, moisture: 20 } },
      { ...reading(), environment: 'real' },
      { ...reading(), pumpOn: true, state: 'WATERING', a: { raw: null, moisture: null } },
    ];
    for (const item of invalid)
      expect(
        (
          await request(app)
            .post('/api/device/telemetry')
            .set('Authorization', `Bearer ${key}`)
            .send({ readings: [item] })
        ).status,
      ).toBe(400);
  });
  it('mantém o horário da última leitura e separa dados reais dos simulados', async () => {
    const old = { ...reading(), measuredAt: new Date(Date.now() - 60000).toISOString() };
    await request(app)
      .post('/api/device/telemetry')
      .set('Authorization', `Bearer ${key}`)
      .send({ readings: [old] });
    const sim = await request(app).get(`/api/data/snapshot?${range()}`).set('Cookie', cookie);
    const real = await request(app)
      .get(`/api/data/snapshot?${range().replace('simulation', 'real')}`)
      .set('Cookie', cookie);
    expect(sim.body.latest.measuredAt).toBe(old.measuredAt);
    expect(sim.body.latest.environment).toBe('simulation');
    expect(real.body.count).toBe(0);
    expect(real.body.latest).toBeNull();
  });
  it('registra consumo manual de forma idempotente com auditoria', async () => {
    const input = {
      eventId: randomUUID(),
      garden: 'B',
      volumeMl: 250,
      occurredAt: new Date().toISOString(),
      responsible: 'Equipe teste',
      notes: '<script>alert(1)</script>',
    };
    expect((await write('/api/data/water?environment=simulation').send(input)).status).toBe(201);
    const repeat = await write('/api/data/water?environment=simulation').send(input);
    expect(repeat.body.duplicate).toBe(true);
    expect(await WaterConsumption.countDocuments()).toBe(1);
    expect(
      await AuditLog.exists({ action: 'water.created', targetId: input.eventId }),
    ).toBeTruthy();
  });
  it('persiste evento estimado sem duplicar o volume', async () => {
    const input = {
      eventId: randomUUID(),
      volumeMl: 24,
      runtimeSeconds: 3,
      flowMlPerSecond: 8,
      occurredAt: new Date().toISOString(),
      reason: 'automatic',
    };
    for (let i = 0; i < 2; i++)
      expect(
        (
          await request(app)
            .post('/api/device/water')
            .set('Authorization', `Bearer ${key}`)
            .send(input)
        ).status,
      ).toBe(200);
    expect(await WaterConsumption.countDocuments()).toBe(1);
    expect(await IrrigationEvent.countDocuments()).toBe(1);
    expect((await WaterConsumption.findOne())?.source).toBe('estimated');
  });
  it('exige confirmação, rejeita repetição e expira comandos', async () => {
    const command = await write('/api/data/commands?environment=simulation').send({
      type: 'STOP',
      payload: {},
    });
    expect(command.status).toBe(202);
    expect(command.body.status).toBe('pending');
    const route = `/api/device/commands/${command.body.commandId}/ack`;
    expect(
      (
        await request(app)
          .post(route)
          .set('Authorization', `Bearer ${key}`)
          .send({ status: 'accepted', message: 'OK' })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .post(route)
          .set('Authorization', `Bearer ${key}`)
          .send({ status: 'accepted', message: 'Replay' })
      ).status,
    ).toBe(409);
    const expired = await DeviceCommandModel.create({
      commandId: randomUUID(),
      deviceId: 'test-simulator',
      environment: 'simulation',
      type: 'STOP',
      payload: {},
      requestedBy: (await User.findOne({ role: 'admin' }))!._id,
      expiresAt: new Date(Date.now() - 1000),
    });
    const poll = await request(app)
      .get('/api/device/commands')
      .set('Authorization', `Bearer ${key}`);
    expect(poll.body).toHaveLength(0);
    expect((await DeviceCommandModel.findById(expired._id))?.status).toBe('expired');
  });
  it('configuração só muda após confirmação e recusa comandos físicos nesta fase', async () => {
    const cmd = await write('/api/data/commands?environment=simulation').send({
      type: 'CONFIG',
      payload: { ...defaultConfiguration, minimum: 40 },
    });
    expect(cmd.status).toBe(202);
    expect(
      (
        await request(app)
          .post(`/api/device/commands/${cmd.body.commandId}/ack`)
          .set('Authorization', `Bearer ${key}`)
          .send({ status: 'accepted', message: 'Validado localmente' })
      ).status,
    ).toBe(200);
    const snapshot = await request(app).get(`/api/data/snapshot?${range()}`).set('Cookie', cookie);
    expect(snapshot.body.configuration.minimum).toBe(40);
    expect(
      (
        await write('/api/data/commands?environment=real').send({
          type: 'MANUAL',
          payload: { seconds: 3 },
        })
      ).status,
    ).toBe(409);
  });
  it('sessão expirada não depende da limpeza TTL para negar acesso', async () => {
    const token = randomBytes(32).toString('hex');
    await Session.create({
      tokenHash: hashToken(token),
      csrfToken: 'expired-test',
      userId: (await User.findOne({ role: 'admin' }))!._id,
      expiresAt: new Date(Date.now() - 1000),
    });
    expect(
      (await request(app).get('/api/auth/me').set('Cookie', `agrosense_session=${token}`)).status,
    ).toBe(401);
  });
  it('Socket.IO recusa conexão anônima e entrega atualizações ao usuário autenticado', async () => {
    const anonymous = connectSocket(socketUrl, {
      path: '/api/socket.io',
      transports: ['websocket'],
      extraHeaders: { Origin: origin },
      reconnection: false,
    });
    const denied = await new Promise<string>((resolve) =>
      anonymous.on('connect_error', (err) => resolve(err.message)),
    );
    expect(denied).toContain('Autenticação');
    anonymous.disconnect();
    const socket = connectSocket(socketUrl, {
      path: '/api/socket.io',
      transports: ['websocket'],
      extraHeaders: { Origin: origin, Cookie: cookie },
      reconnection: false,
    });
    await new Promise<void>((resolve, reject) => {
      socket.on('connect', resolve);
      socket.on('connect_error', reject);
    });
    socket.emit('subscribe', 'simulation');
    const event = new Promise<{ environment: string }>((resolve) =>
      socket.once('data:changed', resolve),
    );
    // Socket subscription and ingestion are separate transports; wait for room membership.
    await new Promise<void>((resolve) => {
      const check = () =>
        service.io.sockets.adapter.rooms.has('simulation') ? resolve() : setTimeout(check, 10);
      check();
    });
    await request(app)
      .post('/api/device/telemetry')
      .set('Authorization', `Bearer ${key}`)
      .send({ readings: [reading()] });
    expect((await event).environment).toBe('simulation');
    socket.disconnect();
  });
});
