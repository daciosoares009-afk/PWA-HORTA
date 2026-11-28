import { describe, expect, it } from 'vitest';
import { allowedOrigins } from '../backend/src/origins';

describe('origens locais', () => {
  it('aceita os dois nomes de loopback somente no desenvolvimento', () => {
    expect(allowedOrigins('http://localhost:5173')).toEqual([
      'http://localhost:5173',
      'http://127.0.0.1:5173',
    ]);
    expect(allowedOrigins('http://127.0.0.1:5173')).toContain('http://localhost:5173');
  });
  it('preserva origem única em produção e em domínios externos', () => {
    expect(allowedOrigins('http://localhost:5173', true)).toEqual(['http://localhost:5173']);
    expect(allowedOrigins('https://horta.example')).toEqual(['https://horta.example']);
  });
});
