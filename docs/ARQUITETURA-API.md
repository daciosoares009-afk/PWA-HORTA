# Arquitetura, contrato e ciência

O ESP32 executa o controle local; a API persiste e distribui; React apresenta. O simulador é outro processo e usa os mesmos endpoints autenticados. O ambiente vem do cadastro do dispositivo, nunca de um campo enviado na telemetria. Banco, índices e filtros mantêm séries reais e sintéticas separadas.

## Dados

User, Session, Device, Garden, SensorReading, IrrigationEvent, WaterConsumption, Calibration, Experiment, ExperimentLog, SystemConfiguration, DeviceCommand e AuditLog usam timestamps. Datas são UTC no banco e America/Fortaleza na interface. SensorReading tem chave única `(deviceId, readingId)`; água e irrigação usam `(environment, eventId)`. A substituição de volume atualiza o mesmo evento e incrementa revisão. O histórico auditado preserva os valores anteriores.

O cadastro de observação no diário não duplica volumes de consumo. Volumes do diário são descritivos; contabilize a água pelo registro de consumo. Ensaios de vazão têm finalidade `calibration` e ficam fora das somas experimentais.

## API de usuário

Todas as rotas `/api/data` exigem sessão. Toda mutação exige origem correta, `X-CSRF-Token` e perfil operador/administrador. Login retorna o token CSRF, mantido em memória pelo frontend; a sessão fica em cookie HttpOnly de oito horas. Credenciais nunca entram em localStorage.

| Método / rota                             | Função                                                                     |
| ----------------------------------------- | -------------------------------------------------------------------------- |
| GET /api/health                           | prontidão do processo após conexão ao banco                                |
| POST /api/auth/login                      | email e password; limitação por IP e bloqueio por conta                    |
| GET /api/auth/me                          | usuário e CSRF da sessão atual                                             |
| POST /api/auth/logout                     | revoga sessão e sockets do usuário                                         |
| GET /api/data/snapshot                    | environment, from, to (ISO UTC); até 5.000 leituras, truncamento explícito |
| POST /api/data/commands                   | solicitação validada; 202 significa pendente, não execução                 |
| POST /api/data/water                      | evento UUID, garden, volumeMl, occurredAt, responsible, notes              |
| POST /api/data/water/:eventId/measurement | volume medido, notes e revisão; substitui estimativa sem duplicar          |
| GET/POST /api/data/logs                   | diário; GET admite garden/species                                          |
| POST /api/data/logs/:id                   | edição com `{revision, entry}`; conflito retorna 409                       |
| GET /api/data/logs/:id/history            | trilha de criação/edições                                                  |
| GET/POST /api/data/experiment             | metodologia e condições iniciais das duas hortas                           |
| GET /api/data/export/:kind                | readings, irrigations, water, comparison, logs; environment/from/to        |
| GET /api/data/audit                       | auditoria, somente administrador                                           |

CSV inclui ambiente e UTC, escapa aspas e neutraliza fórmulas de planilha. O limite é 100.000 registros; acima disso o servidor recusa, sem truncar silenciosamente. Período máximo por consulta: 90 dias. O relatório para impressão pode ser salvo em PDF pela janela de impressão do navegador; não há geração de PDF no servidor.

## API do dispositivo

Cabeçalho `Authorization: Bearer <chave individual>`. Não é cookie nem segredo de usuário. HTTPS em produção e CA verificada no firmware. Valores brutos: ADC de 12 bits. Índices inválidos ou não calibrados: `null`.

```json
{
  "readings": [
    {
      "readingId": "UUID-v4",
      "measuredAt": "2026-11-30T12:00:00.000Z",
      "a": { "raw": 2200, "moisture": null },
      "b": { "raw": 2400, "moisture": null },
      "pumpOn": false,
      "state": "ERROR",
      "runtimeSeconds": 0,
      "firmwareVersion": "esp32-0.2.0",
      "fault": "NOT_CALIBRATED"
    }
  ]
}
```

O bloco é formato ilustrativo, não medição coletada. Substitua `UUID-v4` por UUID real. POST `/api/device/telemetry` aceita até 100 leituras por lote e responde accepted/duplicates. Reenvios preservam identificadores.

GET `/api/device/commands` retorna comandos pendentes não expirados. Cada comando tem commandId, type, payload e expiresAt. POST `/api/device/commands/:id/ack` aceita status accepted/rejected e message; repetição ou expiração retorna 409. CONFIG e calibrações só alteram o estado confirmado no backend após ACK. START_DEMO e injeções de falha são exclusivos do simulador. MANUAL respeita duração e limites do firmware; STOP continua permitido na trava do servidor.

GET `/api/device/configuration` retorna configuração e calibrações para o simulador. O ESP32 mantém a configuração recebida e confirmada em NVS. POST `/api/device/irrigations` registra UUID, UTC, duração, motivo, finalidade de calibração e vazão ou `null`. Sem vazão, registra o acionamento e **não cria água zero**. `/api/device/water` mantém compatibilidade com a ingestão estimada anterior.

Socket.IO usa `/api/socket.io`, sessão autenticada e salas `simulation`/`real`. Evento `data:changed` invalida o snapshot; o frontend faz uma consulta autenticada. Polling REST a cada cinco segundos mantém atualização quando sockets não estão disponíveis. Não há comandos físicos via Socket.IO.

## Estatística e limites

- Índice = `(ADC − seco) / (úmido − seco) × 100`, limitado a 0–100. As referências devem diferir por pelo menos 100 unidades ADC.
- Água estimada = vazão calibrada × duração confirmada. Sem registro não se presume consumo zero.
- Economia = `(B − A) / B × 100`; sem A/B ou com B zero, indisponível. Negativo significa maior consumo registrado na A.
- Média/desvio por amostra e ponderados por duração são distintos. Os intervalos usam a leitura à esquerda. Não são interpolados intervalos maiores que 90 s, valores inválidos ou lacunas.
- Cobertura é tempo observado válido dividido pela janela selecionada. Bordas sem amostras não são extrapoladas.
- Consumo diário é normalizado pela duração da janela; um dia parcial permanece parcial. Registros manuais podem estar incompletos.
- Resultados preliminares, uma unidade por método, sem teste de significância. Sensores medem duas regiões pontuais, não toda a distribuição de água da caixa.
