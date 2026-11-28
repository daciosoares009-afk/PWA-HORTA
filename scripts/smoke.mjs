import { loadEnvFile } from 'node:process';
import { readFile, writeFile } from 'node:fs/promises';
loadEnvFile('.env');
const origin = process.env.FRONTEND_ORIGIN;
const base = process.env.API_URL;
const health = await fetch(`${base}/api/health`);
if (!health.ok) throw new Error('API não está pronta.');
const web = await fetch(origin);
if (!web.ok) throw new Error('Frontend indisponível.');
const login = await fetch(`${base}/api/auth/login`, {
  method: 'POST',
  headers: { Origin: origin, 'Content-Type': 'application/json' },
  body: JSON.stringify({
    email: process.env.BOOTSTRAP_ADMIN_EMAIL,
    password: process.env.BOOTSTRAP_ADMIN_PASSWORD,
  }),
});
if (!login.ok) throw new Error('Login falhou. Verifique credenciais locais.');
const cookie = login.headers.getSetCookie()[0]?.split(';')[0];
const { csrfToken } = await login.json();
try {
  const query = new URLSearchParams({
    environment: 'simulation',
    from: new Date(Date.now() - 86400000).toISOString(),
    to: new Date().toISOString(),
  });
  const snapshot = await fetch(`${base}/api/data/snapshot?${query}`, {
    headers: { Cookie: cookie },
  }).then((r) => r.json());
  const baseline = {
    count: snapshot.count,
    water: snapshot.waterCount,
    logs: snapshot.logs.length,
    latest: snapshot.latest?.measuredAt,
  };
  const real = await fetch(
    `${base}/api/data/snapshot?${new URLSearchParams({ ...Object.fromEntries(query), environment: 'real' })}`,
    { headers: { Cookie: cookie } },
  ).then((r) => r.json());
  if (real.readings.some((r) => r.environment !== 'real')) throw new Error('Isolamento inválido.');
  const csv = await fetch(`${base}/api/data/export/readings?${query}`, {
    headers: { Cookie: cookie },
  });
  if (!csv.ok || !(await csv.text()).includes('ambiente')) throw new Error('CSV inválido.');
  if (process.argv.includes('--baseline'))
    await writeFile('.local/smoke-baseline.json', JSON.stringify(baseline));
  if (process.argv.includes('--verify')) {
    const before = JSON.parse(await readFile('.local/smoke-baseline.json', 'utf8'));
    if (
      baseline.count < before.count ||
      baseline.water < before.water ||
      baseline.logs < before.logs
    )
      throw new Error('Dados diminuíram após reinício.');
  }
  console.log(
    JSON.stringify(
      {
        frontend: 'ok',
        api: 'ok',
        login: 'ok',
        csv: 'ok',
        simulation: baseline,
        realReadings: real.count,
        persistence: process.argv.includes('--verify')
          ? 'preservada após reinício'
          : 'baseline opcional',
      },
      null,
      2,
    ),
  );
} finally {
  await fetch(`${base}/api/auth/logout`, {
    method: 'POST',
    headers: {
      Cookie: cookie,
      Origin: origin,
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrfToken,
    },
    body: '{}',
  });
}
