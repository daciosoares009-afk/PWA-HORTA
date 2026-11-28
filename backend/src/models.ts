import mongoose, { Schema } from 'mongoose';

const environment = { type: String, enum: ['simulation', 'real'], required: true };
const garden = { type: String, enum: ['A', 'B'], required: true };
const timestampOptions = { timestamps: true as const, strict: 'throw' as const };
const userSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true },
    name: { type: String, required: true, maxlength: 100 },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['admin', 'operator', 'visitor'], required: true },
    active: { type: Boolean, default: true },
    failedLogins: { type: Number, default: 0 },
    lockedUntil: Date,
  },
  timestampOptions,
);
export const User = mongoose.model('User', userSchema);
const sessionSchema = new Schema(
  {
    tokenHash: { type: String, required: true, unique: true },
    csrfToken: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  timestampOptions,
);
export const Session = mongoose.model('Session', sessionSchema);
export const Device = mongoose.model(
  'Device',
  new Schema(
    {
      deviceId: { type: String, required: true, unique: true },
      environment,
      keyHash: { type: String, required: true, select: false },
      enabled: { type: Boolean, default: true },
      controlsEnabled: { type: Boolean, default: false },
      hardwareVerifiedAt: Date,
      lastSeenAt: Date,
      firmwareVersion: String,
    },
    timestampOptions,
  ),
);
const gardenModelSchema = new Schema(
  {
    gardenId: garden,
    environment,
    name: { type: String, required: true },
    species: String,
    dimensions: String,
    soilComposition: String,
    sunExposure: String,
    initialMoisture: { type: Number, min: 0, max: 100 },
  },
  timestampOptions,
);
gardenModelSchema.index({ environment: 1, gardenId: 1 }, { unique: true });
export const Garden = mongoose.model('Garden', gardenModelSchema);
const sample = new Schema(
  {
    raw: { type: Number, min: 0, max: 4095, default: null },
    moisture: { type: Number, min: 0, max: 100, default: null },
  },
  { _id: false },
);
const readingSchema = new Schema(
  {
    readingId: { type: String, required: true },
    deviceId: { type: String, required: true },
    environment,
    measuredAt: { type: Date, required: true },
    a: { type: sample, required: true },
    b: { type: sample, required: true },
    pumpOn: { type: Boolean, required: true },
    state: {
      type: String,
      enum: ['IDLE', 'WATERING', 'SOAKING', 'COOLDOWN', 'ERROR'],
      required: true,
    },
    runtimeSeconds: { type: Number, min: 0, required: true },
    firmwareVersion: { type: String, required: true },
    fault: { type: String, default: null },
  },
  timestampOptions,
);
readingSchema.index({ deviceId: 1, readingId: 1 }, { unique: true });
readingSchema.index({ environment: 1, measuredAt: -1 });
export const SensorReading = mongoose.model('SensorReading', readingSchema);
const waterModelSchema = new Schema(
  {
    eventId: { type: String, required: true },
    environment,
    garden,
    deviceId: String,
    volumeMl: { type: Number, min: 0, required: true },
    source: { type: String, enum: ['estimated', 'manual', 'measured'], required: true },
    occurredAt: { type: Date, required: true },
    responsible: { type: String, required: true },
    notes: { type: String, maxlength: 1000, default: '' },
    runtimeSeconds: Number,
    flowMlPerSecond: Number,
    purpose: { type: String, enum: ['experiment', 'calibration'], default: 'experiment' },
    revision: { type: Number, default: 0 },
  },
  timestampOptions,
);
waterModelSchema.index({ environment: 1, eventId: 1 }, { unique: true });
waterModelSchema.index({ environment: 1, occurredAt: -1 });
export const WaterConsumption = mongoose.model('WaterConsumption', waterModelSchema);
const irrigationSchema = new Schema(
  {
    eventId: { type: String, required: true },
    environment,
    garden,
    deviceId: { type: String, required: true },
    reason: { type: String, enum: ['automatic', 'manual'], required: true },
    occurredAt: { type: Date, default: null },
    receivedAt: { type: Date, default: Date.now },
    flowMlPerSecond: { type: Number, default: null },
    runtimeSeconds: { type: Number, min: 0, required: true },
    calibration: { type: Boolean, default: false },
  },
  timestampOptions,
);
irrigationSchema.index({ environment: 1, eventId: 1 }, { unique: true });
export const IrrigationEvent = mongoose.model('IrrigationEvent', irrigationSchema);
export const Calibration = mongoose.model(
  'Calibration',
  new Schema(
    {
      deviceId: { type: String, required: true },
      environment,
      kind: { type: String, enum: ['sensor', 'flow'], required: true },
      garden,
      dry: Number,
      wet: Number,
      flowMlPerSecond: Number,
      calibratedAt: { type: Date, required: true },
      conditions: String,
      trials: [{ eventId: String, volumeMl: Number, runtimeSeconds: Number, _id: false }],
      createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    },
    timestampOptions,
  ),
);
export const Experiment = mongoose.model(
  'Experiment',
  new Schema(
    {
      name: { type: String, required: true },
      environment,
      objective: String,
      hypothesis: String,
      methodology: String,
      controlledVariables: [String],
      startedAt: Date,
      endedAt: Date,
      gardens: [{ type: Schema.Types.ObjectId, ref: 'Garden' }],
    },
    timestampOptions,
  ),
);
export const ExperimentLog = mongoose.model(
  'ExperimentLog',
  new Schema(
    {
      environment,
      garden,
      occurredAt: { type: Date, required: true },
      activity: { type: String, required: true, maxlength: 100 },
      species: { type: String, enum: ['rúcula', 'coentro'], required: true },
      germinationObserved: Boolean,
      germinatedCount: { type: Number, min: 0 },
      volumeMl: { type: Number, min: 0 },
      interventionMinutes: { type: Number, min: 0, default: 0 },
      revision: { type: Number, default: 0 },
      revisions: [
        { revision: Number, actor: String, at: Date, entry: Schema.Types.Mixed, _id: false },
      ],
      responsible: { type: String, required: true, maxlength: 100 },
      heightCm: { type: Number, min: 0 },
      leafCount: { type: Number, min: 0 },
      visualCondition: String,
      notes: { type: String, maxlength: 2000 },
      createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    },
    timestampOptions,
  ),
);
const configurationModelSchema = new Schema(
  {
    environment,
    automatic: { type: Boolean, required: true },
    minimum: { type: Number, required: true },
    target: { type: Number, required: true },
    pulseSeconds: { type: Number, required: true },
    soakSeconds: { type: Number, required: true },
    cooldownSeconds: { type: Number, required: true },
    maxRuntimeSeconds: { type: Number, required: true },
    maxAttempts: { type: Number, required: true },
  },
  timestampOptions,
);
configurationModelSchema.index({ environment: 1 }, { unique: true });
export const SystemConfiguration = mongoose.model('SystemConfiguration', configurationModelSchema);
const commandModelSchema = new Schema(
  {
    commandId: { type: String, required: true, unique: true },
    environment,
    deviceId: { type: String, required: true },
    type: {
      type: String,
      enum: [
        'START_DEMO',
        'MANUAL',
        'STOP',
        'CONFIG',
        'DISCONNECT',
        'SENSOR_FAILURE',
        'RECOVER',
        'MANUAL_B',
        'CALIBRATE_SENSOR',
        'CALIBRATE_FLOW',
      ],
      required: true,
    },
    payload: { type: Schema.Types.Mixed, required: true },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'rejected', 'expired'],
      default: 'pending',
    },
    expiresAt: { type: Date, required: true },
    acknowledgedAt: Date,
    message: { type: String, maxlength: 200 },
    requestedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  timestampOptions,
);
commandModelSchema.index({ deviceId: 1, status: 1, expiresAt: 1 });
export const DeviceCommandModel = mongoose.model('DeviceCommand', commandModelSchema);
export const AuditLog = mongoose.model(
  'AuditLog',
  new Schema(
    {
      actor: { type: String, required: true },
      action: { type: String, required: true },
      environment: { type: String, enum: ['simulation', 'real'] },
      targetId: String,
      details: Schema.Types.Mixed,
    },
    timestampOptions,
  ),
);
