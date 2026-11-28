import { describe, expect, it } from 'vitest';
import { IrrigationController } from '../shared/src/controller';
import { defaultConfiguration } from '../shared/src/contracts';
import { SimulatorEngine } from '../simulator/src/engine';

describe('controle local e segurança da bomba simulada', () => {
  it('inicializa desligada e com automático desativado', () => {
    const c = new IrrigationController();
    expect(c.pumpOn).toBe(false);
    c.tick(0, 20);
    expect(c.state).toBe('IDLE');
  });
  it('executa pulso, infiltração e intervalo mínimo antes da próxima tentativa', () => {
    const c = new IrrigationController();
    c.configure({ ...defaultConfiguration, automatic: true });
    c.tick(0, 30);
    expect(c.state).toBe('WATERING');
    c.tick(3000, 30);
    expect(c.state).toBe('SOAKING');
    expect(c.runtimeSeconds).toBe(3);
    expect(c.requestManual(4000, 1, 30)).toBe(false);
    c.tick(33000, 30);
    expect(c.state).toBe('COOLDOWN');
    c.tick(62999, 30);
    expect(c.pumpOn).toBe(false);
    c.tick(63000, 30);
    expect(c.state).toBe('WATERING');
  });
  it('usa histerese até a meta, sem reiniciar acima do mínimo', () => {
    const c = new IrrigationController();
    c.configure({ ...defaultConfiguration, automatic: true });
    c.tick(0, 30);
    c.tick(3000, 40);
    c.tick(33000, 45);
    c.tick(63000, 56);
    expect(c.state).toBe('IDLE');
    c.tick(64000, 40);
    expect(c.pumpOn).toBe(false);
  });
  it('falha de sensor desliga a bomba e exige recuperação explícita', () => {
    const c = new IrrigationController();
    c.configure({ ...defaultConfiguration, automatic: true });
    c.tick(0, 20);
    c.tick(1000, null);
    expect(c.pumpOn).toBe(false);
    expect(c.fault).toBe('SENSOR_INVALID');
    c.tick(2000, 30);
    expect(c.state).toBe('ERROR');
    expect(c.requestManual(3000, 1, null)).toBe(false);
    expect(c.recover(4000, 40)).toBe(true);
    expect(c.state).toBe('COOLDOWN');
  });
  it('manual não ignora duração, cooldown ou tentativas', () => {
    const c = new IrrigationController();
    expect(c.requestManual(0, 10, 20)).toBe(false);
    expect(c.requestManual(0, 3, 20)).toBe(true);
    c.tick(3000, 20);
    expect(c.requestManual(4000, 3, 20)).toBe(false);
    c.attempts = c.config.maxAttempts;
    c.state = 'IDLE';
    expect(c.requestManual(70000, 3, 20)).toBe(false);
  });
  it('bloqueia novas tentativas e protege o limite acumulado', () => {
    const c = new IrrigationController();
    c.configure({ ...defaultConfiguration, automatic: true, maxAttempts: 1 });
    c.tick(0, 20);
    c.tick(3000, 20);
    c.tick(33000, 20);
    c.tick(63000, 20);
    expect(c.fault).toBe('ATTEMPT_LIMIT');
    expect(c.pumpOn).toBe(false);
    const d = new IrrigationController();
    d.runtimeSeconds = 29;
    d.configure({ ...defaultConfiguration, automatic: true });
    d.tick(0, 20);
    expect(d.fault).toBe('RUNTIME_LIMIT');
    expect(d.recover(100, 40)).toBe(false);
  });
  it('para mesmo sem conexão com o backend', () => {
    const c = new IrrigationController();
    expect(c.requestManual(0, 3, 40)).toBe(true);
    c.tick(1000, 40);
    c.tick(10000, 40);
    expect(c.pumpOn).toBe(false);
    expect(c.runtimeSeconds).toBe(3);
  });
  it('simula secagem, infiltração, falha e eventos sem sensores inexistentes', () => {
    const e = new SimulatorEngine();
    e.configure({ ...defaultConfiguration, automatic: true });
    for (let t = 0; t <= 20000000; t += 1000) e.tick(t);
    expect(e.waterEvents.length).toBeGreaterThan(0);
    expect(e.b).toBeLessThan(49);
    expect(e.waterEvents[0].volumeMl).toBe(e.waterEvents[0].runtimeSeconds * 8);
    e.failedSensor = true;
    const reading = e.tick(20001000);
    expect(reading.a.moisture).toBeNull();
    expect(reading.pumpOn).toBe(false);
    expect(Object.keys(reading)).not.toContain('temperature');
  });
});
