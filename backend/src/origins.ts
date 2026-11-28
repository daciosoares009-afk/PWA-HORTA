export function allowedOrigins(origin: string, production = false): string[] {
  const allowed = [origin];
  const url = new URL(origin);
  if (
    !production &&
    url.protocol === 'http:' &&
    ['localhost', '127.0.0.1'].includes(url.hostname)
  ) {
    url.hostname = url.hostname === 'localhost' ? '127.0.0.1' : 'localhost';
    allowed.push(url.origin);
  }
  return allowed;
}
