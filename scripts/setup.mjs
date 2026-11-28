import { randomBytes } from 'node:crypto';
import { mkdir, writeFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
await mkdir(path.join(root, '.local'), { recursive: true });
const envPath = path.join(root, '.env');
try {
  await access(envPath);
  console.log('O arquivo .env já existe; configurações e credenciais preservadas.');
} catch {
  const password = randomBytes(24).toString('base64url');
  const deviceKey = randomBytes(32).toString('base64url');
  const email = 'admin@agrosense.local';
  await writeFile(
    envPath,
    [
      'NODE_ENV=development',
      'PORT=3001',
      'FRONTEND_ORIGIN=http://localhost:5173',
      'DATABASE_MODE=local',
      'MONGODB_URI=mongodb://127.0.0.1:27027/agrosense',
      `BOOTSTRAP_ADMIN_EMAIL=${email}`,
      `BOOTSTRAP_ADMIN_PASSWORD=${password}`,
      `SIMULATOR_DEVICE_KEY=${deviceKey}`,
      'SIMULATOR_DEVICE_ID=esp32-simulator',
      'API_URL=http://localhost:3001',
      '',
    ].join('\n'),
    { mode: 0o600, flag: 'wx' },
  );
  await writeFile(
    path.join(root, '.local', 'acesso-local.txt'),
    `AgroSense — acesso exclusivo de desenvolvimento\nURL: http://localhost:5173\nE-mail: ${email}\nSenha: ${password}\n\nCredenciais aleatórias geradas localmente. Não compartilhar ou versionar.\n`,
    { mode: 0o600, flag: 'wx' },
  );
  console.log('Configuração criada. Credenciais em .local/acesso-local.txt (não versionado).');
}
console.log('Execute npm run dev. A primeira execução baixa o MongoDB local.');
