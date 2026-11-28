import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import { z } from 'zod';
import { getConfig, root } from './config';
import { hashToken } from './auth';
import { AuditLog, Device } from './models';

const [action, rawId, confirmation] = process.argv.slice(2);
const deviceId = z
  .string()
  .regex(/^[a-zA-Z0-9_-]{1,64}$/)
  .parse(rawId);
await mongoose.connect(getConfig().MONGODB_URI);
try {
  if (action === 'create') {
    if (await Device.exists({ environment: 'real' }))
      throw new Error(
        'Já existe dispositivo real. Não criar uma segunda fonte para as mesmas hortas.',
      );
    const key = randomBytes(32).toString('base64url');
    await Device.create({
      deviceId,
      environment: 'real',
      keyHash: hashToken(key),
      controlsEnabled: false,
    });
    await mkdir(path.join(root, '.local'), { recursive: true });
    await writeFile(
      path.join(root, '.local', `dispositivo-${deviceId}.txt`),
      `Identificador: ${deviceId}\nToken: ${key}\nControle bloqueado até ensaios físicos. Copie o token apenas para firmware/include/secrets.h.\n`,
      { mode: 0o600, flag: 'wx' },
    );
    await AuditLog.create({
      actor: 'local-admin-cli',
      action: 'device.provisioned',
      environment: 'real',
      targetId: deviceId,
    });
    console.log(
      'Dispositivo provisionado. Token somente no arquivo ignorado .local/dispositivo-<id>.txt.',
    );
  } else if (action === 'enable' && confirmation === '--confirm-hardware-tested') {
    const result = await Device.updateOne(
      { deviceId, environment: 'real' },
      { $set: { controlsEnabled: true, hardwareVerifiedAt: new Date() } },
    );
    if (!result.matchedCount) throw new Error('Dispositivo não encontrado.');
    await AuditLog.create({
      actor: 'local-admin-cli',
      action: 'device.hardware_verified_by_operator',
      environment: 'real',
      targetId: deviceId,
    });
    console.log(
      'Validação física declarada pelo operador. O firmware continua exigindo HARDWARE_VERIFIED local.',
    );
  } else
    throw new Error(
      'Uso: device:provision create <id> OU enable <id> --confirm-hardware-tested (somente após ensaios reais).',
    );
} finally {
  await mongoose.disconnect();
}
