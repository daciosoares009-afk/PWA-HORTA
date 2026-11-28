import { randomBytes } from 'node:crypto';
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import { z } from 'zod';
import { getConfig, root } from './config';
import { hashPassword } from './auth';
import { AuditLog, User } from './models';

// Run while the development API/MongoDB is running. No public registration endpoint.
const [emailArg, roleArg, ...nameArgs] = process.argv.slice(2);
const input = z
  .object({
    email: z.email(),
    role: z.enum(['admin', 'operator', 'visitor']),
    name: z.string().min(2).max(100),
  })
  .parse({ email: emailArg, role: roleArg, name: nameArgs.join(' ') });
const config = getConfig();
await mongoose.connect(config.MONGODB_URI);
try {
  if (await User.exists({ email: input.email.toLowerCase() }))
    throw new Error('Usuário já existe.');
  const password = randomBytes(24).toString('base64url');
  const user = await User.create({ ...input, passwordHash: await hashPassword(password) });
  await AuditLog.create({ actor: 'local-admin-cli', action: 'user.created', targetId: user.id });
  await mkdir(path.join(root, '.local'), { recursive: true });
  const output = path.join(root, '.local', `acesso-${user.id}.txt`);
  await writeFile(output, `E-mail: ${input.email}\nSenha: ${password}\nPerfil: ${input.role}\n`, {
    mode: 0o600,
    flag: 'wx',
  });
  console.log(`Usuário criado. Credenciais em ${output}`);
} finally {
  await mongoose.disconnect();
}
