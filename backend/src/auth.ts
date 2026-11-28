import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { NextFunction, Request, Response } from 'express';
import { Session, User } from './models';
import type { UserView } from '../../shared/src/contracts';

const scrypt = promisify(scryptCallback);
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const derived = (await scrypt(password, salt, 64)) as Buffer;
  return `${salt}:${derived.toString('hex')}`;
}
export async function verifyPassword(password: string, stored: string) {
  const [salt, encoded] = stored.split(':');
  const derived = (await scrypt(password, salt || 'agrosense-unknown-user', 64)) as Buffer;
  const expected = Buffer.from(encoded || '00'.repeat(64), 'hex');
  return expected.length === derived.length && timingSafeEqual(expected, derived);
}
export interface AuthRequest extends Request {
  user?: UserView;
  session?: { id: string; csrfToken: string };
  device?: { deviceId: string; environment: 'simulation' | 'real' };
}
export async function authenticate(req: AuthRequest, res: Response, next: NextFunction) {
  const token = req.cookies?.agrosense_session as unknown;
  if (typeof token !== 'string' || token.length > 128) {
    res.status(401).json({ message: 'Faça login para continuar.' });
    return;
  }
  const session = await Session.findOne({
    tokenHash: hashToken(token),
    expiresAt: { $gt: new Date() },
  });
  if (!session) {
    res.status(401).json({ message: 'Sua sessão expirou. Entre novamente.' });
    return;
  }
  const user = await User.findOne({ _id: session.userId, active: true });
  if (!user) {
    res.status(401).json({ message: 'Usuário indisponível.' });
    return;
  }
  req.user = {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role as UserView['role'],
  };
  req.session = { id: session.id, csrfToken: session.csrfToken };
  next();
}
export function operator(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.user || !['admin', 'operator'].includes(req.user.role)) {
    res.status(403).json({ message: 'Seu perfil permite apenas leitura.' });
    return;
  }
  next();
}
export function csrf(req: AuthRequest, res: Response, next: NextFunction) {
  const token = req.headers['x-csrf-token'];
  if (typeof token !== 'string' || token !== req.session?.csrfToken) {
    res.status(403).json({ message: 'Token de segurança inválido. Entre novamente.' });
    return;
  }
  next();
}
