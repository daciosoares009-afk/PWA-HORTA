export { waterSummary as getSummary } from '../../shared/src/science';
export const commandName = (type: string) =>
  ({
    START_DEMO: 'Início da simulação',
    MANUAL: 'Irrigação temporizada',
    STOP: 'Parada solicitada',
    CONFIG: 'Configuração da irrigação',
    DISCONNECT: 'Teste de desconexão',
    SENSOR_FAILURE: 'Teste de falha no sensor',
    RECOVER: 'Recuperação do sensor',
    MANUAL_B: 'Irrigação simulada da horta B',
    CALIBRATE_SENSOR: 'Calibração do sensor',
    CALIBRATE_FLOW: 'Calibração da vazão',
  })[type] ?? type;
export const statusName = (status: string) =>
  ({
    pending: 'Aguardando confirmação',
    accepted: 'Confirmado pelo dispositivo',
    rejected: 'Recusado pelo dispositivo',
    expired: 'Expirado sem confirmação',
  })[status] ?? status;
