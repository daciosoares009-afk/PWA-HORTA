import { describe, it, expect } from 'vitest';
import { fortalezaToUtc } from '../frontend/src/format';
describe('horários de coleta em Fortaleza', () => {
  it('preserva a data escolhida e converte minutos ou segundos para UTC', () => {
    expect(fortalezaToUtc('2026-11-25T18:26')).toBe('2026-11-25T21:26:00.000Z');
    expect(fortalezaToUtc('2026-11-26T23:59:30')).toBe('2026-11-27T02:59:30.000Z');
  });
  it('rejeita datas inexistentes, horários inválidos e valores vazios', () => {
    for (const input of ['', '2026-02-30T12:00', '2026-11-26T25:00', '2026-11-26T12:00Z'])
      expect(() => fortalezaToUtc(input)).toThrow();
  });
});
