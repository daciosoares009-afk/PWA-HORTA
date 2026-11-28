import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnvFile } from 'node:process';
import {
  configurationSchema,
  type DeviceCommand,
  type Telemetry,
} from '../../shared/src/contracts';
import { SimulatorEngine, type SimulatedWater } from './engine';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
if (existsSync(path.join(root, '.env'))) loadEnvFile(path.join(root, '.env'));
const apiUrl = process.env.API_URL ?? 'http://localhost:3001';
const key = process.env.SIMULATOR_DEVICE_KEY;
if (!key || key.length < 32) throw new Error('Execute npm run setup para provisionar o simulador.');
if (!apiUrl.startsWith('https://') && !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(apiUrl))
  throw new Error('HTTPS obrigatório fora do loopback.');
const engine = new SimulatorEngine();
const pendingReadings: Telemetry[] = [];
const pendingWater: SimulatedWater[] = [];
const processed = new Set<string>();
let running = false,
  offlineUntil = 0,
  busy = false,
  failures = 0,
  nextAttempt = 0;

async function request(route: string, body?: unknown): Promise<unknown> {
  const response = await fetch(`${apiUrl}/api/device${route}`, {
    method: body === undefined ? 'GET' : 'POST',
    signal: AbortSignal.timeout(5000),
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}
async function flush() {
  while (pendingReadings.length) {
    const batch = pendingReadings.slice(0, 100);
    await request('/telemetry', { readings: batch });
    pendingReadings.splice(0, batch.length);
  }
  while (pendingWater.length) {
    const { volumeMl: _volume, ...event } = pendingWater[0];
    void _volume;
    await request('/irrigations', event);
    pendingWater.shift();
  }
}
async function execute(command: DeviceCommand) {
  if (processed.has(command.commandId) || Date.parse(command.expiresAt) <= Date.now()) return;
  let accepted = true,
    message = 'Confirmado pelo simulador.';
  const now = Date.now();
  switch (command.type) {
    case 'START_DEMO': {
      if (running) {
        accepted = false;
        message = 'O simulador já está ativo.';
        break;
      }
      const stored = (await request('/configuration')) as Record<string, unknown>;
      const config = configurationSchema.parse(
        Object.fromEntries(Object.keys(configurationSchema.shape).map((k) => [k, stored[k]])),
      );
      engine.configure(config);
      const calibrations = stored.calibrations as
        | { garden: string; kind: string; dry: number; wet: number; flowMlPerSecond: number }[]
        | undefined;
      const a = calibrations?.find((c) => c.kind === 'sensor' && c.garden === 'A'),
        b = calibrations?.find((c) => c.kind === 'sensor' && c.garden === 'B'),
        flow = calibrations?.find((c) => c.kind === 'flow');
      if (a) engine.calibrationA = { dry: a.dry, wet: a.wet };
      if (b) engine.calibrationB = { dry: b.dry, wet: b.wet };
      if (flow) engine.flowMlPerSecond = flow.flowMlPerSecond;
      running = true;
      const start = now - command.payload.historyHours * 3600000;
      for (let t = start; t < now; t += 1000) {
        const reading = engine.tick(t);
        if ((t - start) % 30000 === 0) pendingReadings.push(reading);
      }
      pendingWater.push(...engine.waterEvents.splice(0));
      message = command.payload.historyHours
        ? '6 horas sintéticas geradas. Nenhum resultado físico.'
        : 'Simulador iniciado.';
      break;
    }
    case 'MANUAL':
      accepted =
        running && engine.manual(now, command.payload.seconds, command.payload.calibration);
      message = accepted
        ? 'Pulso autorizado pelas proteções locais.'
        : 'Pulso recusado: verifique estado, sensor e limites locais.';
      break;
    case 'STOP':
      engine.controller.stop(now);
      break;
    case 'CONFIG':
      engine.configure(command.payload);
      break;
    case 'CALIBRATE_SENSOR':
      if (command.payload.garden === 'A')
        engine.calibrationA = { dry: command.payload.dry, wet: command.payload.wet };
      else engine.calibrationB = { dry: command.payload.dry, wet: command.payload.wet };
      break;
    case 'CALIBRATE_FLOW':
      engine.flowMlPerSecond = command.payload.flowMlPerSecond;
      break;
    case 'DISCONNECT':
      offlineUntil = now + 45000;
      message = 'Conexão será interrompida por 45 segundos. Controle local continua.';
      break;
    case 'SENSOR_FAILURE':
      engine.failedSensor = true;
      break;
    case 'RECOVER':
      engine.failedSensor = false;
      accepted = engine.controller.recover(now, engine.a);
      message = accepted
        ? 'Sensor restaurado; intervalo de segurança mantido.'
        : 'Limite acumulado exige inspeção e reinício local do simulador.';
      break;
    case 'MANUAL_B':
      engine.manualB(command.payload.volumeMl);
      break;
  }
  // Expired commands are never executed intentionally; START_DEMO generation is bounded and local.
  processed.add(command.commandId);
  if (processed.size > 1000) processed.delete(processed.values().next().value!);
  await request(`/commands/${command.commandId}/ack`, {
    status: accepted ? 'accepted' : 'rejected',
    message,
  });
}

console.log(
  'Simulador provisionado. Aguardando “Iniciar simulação” no aplicativo. Dados sempre identificados como simulados.',
);
const localTimer = setInterval(() => {
  if (!running) return;
  pendingReadings.push(engine.tick(Date.now()));
  pendingWater.push(...engine.waterEvents.splice(0));
  if (pendingReadings.length > 1000) {
    pendingReadings.shift();
    console.warn('Fila de leituras cheia: leitura mais antiga descartada; lacuna preservada.');
  }
  if (pendingWater.length > 1000) {
    engine.controller.stop(Date.now());
    running = false;
    console.warn('Fila de eventos cheia: simulação interrompida.');
  }
}, 1000);
const networkTimer = setInterval(() => {
  if (busy || Date.now() < offlineUntil || Date.now() < nextAttempt) return;
  busy = true;
  void (async () => {
    try {
      const commands = (await request('/commands')) as DeviceCommand[];
      for (const command of commands) await execute(command);
      await flush();
      failures = 0;
    } catch {
      failures++;
      nextAttempt = Date.now() + Math.min(30000, 1000 * 2 ** Math.min(failures, 5));
      if (failures === 1)
        console.warn('API indisponível. Retentativa com backoff; controle local preservado.');
    } finally {
      busy = false;
    }
  })();
}, 1000);
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, () => {
    engine.controller.stop(Date.now());
    clearInterval(localTimer);
    clearInterval(networkTimer);
    process.exit(0);
  });
