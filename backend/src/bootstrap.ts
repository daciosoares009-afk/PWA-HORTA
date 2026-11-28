import { defaultConfiguration } from '../../shared/src/contracts';
import { hashPassword, hashToken } from './auth';
import { Device, Garden, SystemConfiguration, User } from './models';

export async function bootstrap(config: {
  BOOTSTRAP_ADMIN_EMAIL?: string;
  BOOTSTRAP_ADMIN_PASSWORD?: string;
  SIMULATOR_DEVICE_KEY?: string;
  SIMULATOR_DEVICE_ID: string;
}) {
  if (
    config.BOOTSTRAP_ADMIN_EMAIL &&
    config.BOOTSTRAP_ADMIN_PASSWORD &&
    !(await User.exists({ email: config.BOOTSTRAP_ADMIN_EMAIL }))
  ) {
    await User.create({
      email: config.BOOTSTRAP_ADMIN_EMAIL,
      name: 'Equipe AgroSense',
      role: 'admin',
      passwordHash: await hashPassword(config.BOOTSTRAP_ADMIN_PASSWORD),
    });
  }
  if (config.SIMULATOR_DEVICE_KEY) {
    await Device.updateOne(
      { deviceId: config.SIMULATOR_DEVICE_ID },
      {
        $set: { keyHash: hashToken(config.SIMULATOR_DEVICE_KEY) },
        $setOnInsert: { environment: 'simulation', enabled: true },
      },
      { upsert: true },
    );
  }
  for (const environment of ['simulation', 'real'] as const) {
    await SystemConfiguration.updateOne(
      { environment },
      { $setOnInsert: { ...defaultConfiguration, automatic: environment === 'simulation' } },
      { upsert: true },
    );
    for (const gardenId of ['A', 'B']) {
      await Garden.updateOne(
        { environment, gardenId },
        {
          $setOnInsert: {
            name: gardenId === 'A' ? 'Horta automatizada' : 'Horta tradicional',
            species: 'Rúcula e coentro',
            soilComposition: 'Terra preparada com palha de arroz',
          },
        },
        { upsert: true },
      );
    }
  }
}
