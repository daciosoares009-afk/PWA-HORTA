export const number = (value: number | null | undefined, digits = 1) =>
  value === null || value === undefined
    ? '—'
    : new Intl.NumberFormat('pt-BR', { maximumFractionDigits: digits }).format(value);
export const dateTime = (value: string | null | undefined, full = false) =>
  value
    ? new Intl.DateTimeFormat('pt-BR', {
        timeZone: 'America/Fortaleza',
        ...(full ? { day: '2-digit', month: '2-digit', year: 'numeric' } : {}),
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(new Date(value))
    : 'Sem comunicação';
export const localDateTime = () => new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 16);
export function fortalezaToUtc(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value))
    throw new Error('Informe uma data e horário válidos.');
  const normalized = value.length === 16 ? `${value}:00` : value;
  const result = new Date(`${normalized}-03:00`);
  if (
    !Number.isFinite(result.getTime()) ||
    new Date(result.getTime() - 3 * 3600000).toISOString().slice(0, 19) !== normalized
  )
    throw new Error('Data ou horário inválidos.');
  return result.toISOString();
}
