import { useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  Beaker,
  Check,
  Droplets,
  FlaskConical,
  Gauge,
  Leaf,
  Pause,
  Play,
  ShieldCheck,
  SlidersHorizontal,
  Timer,
  WifiOff,
} from 'lucide-react';
import {
  configurationSchema,
  type CommandInput,
  type Configuration,
  type Snapshot,
} from '../../shared/src/contracts';
import { moistureStats } from '../../shared/src/science';
import { MoistureChart, WaterChart } from './Charts';
import { Empty, GardenMetric, Panel, Table, Tag } from './ui';
import { dateTime, number } from './format';
import { commandName, getSummary, statusName } from './summaries';
import { api } from './api';

export type PageProps = {
  data: Snapshot;
  stale: boolean;
  canEdit: boolean;
  command: (input: CommandInput) => Promise<void>;
  onWater: () => void;
  pending: boolean;
};
export function Overview(props: PageProps) {
  const { data, stale, onWater, command, pending, canEdit } = props;
  const { a, b, aCount, bCount, saving, runtime, irrigationACount, unknownVolume } =
    getSummary(data);
  const latest = data.latest;
  return (
    <>
      {unknownVolume > 0 && (
        <div className="notice">
          <AlertTriangle size={18} />
          <p>
            {unknownVolume} acionamento(s) da horta A sem volume disponível. Calibre a vazão para
            futuras irrigações ou registre o volume efetivamente medido no evento. A diferença
            percentual fica indisponível até completar os registros.
          </p>
        </div>
      )}
      {!latest && (
        <div className="welcome-panel">
          <div className="welcome-art">
            <Leaf size={40} />
            <span />
            <span />
          </div>
          <div>
            <Tag kind="green">Experimento pronto para começar</Tag>
            <h2>Vamos observar o que os dados dizem.</h2>
            <p>
              Inicie o simulador para explorar as duas hortas. Os dados reais terão um ambiente
              próprio.
            </p>
          </div>
          {canEdit && data.environment === 'simulation' && (
            <button
              className="button primary"
              disabled={pending}
              onClick={() =>
                void command({ type: 'START_DEMO', payload: { historyHours: data.count ? 0 : 6 } })
              }
            >
              <Play size={16} />
              Iniciar simulação
            </button>
          )}
        </div>
      )}
      <div className="metrics-grid">
        <GardenMetric
          garden="A"
          moisture={latest?.a.moisture ?? null}
          raw={latest?.a.raw ?? null}
          minimum={data.configuration.minimum}
          target={data.configuration.target}
        />
        <GardenMetric
          garden="B"
          moisture={latest?.b.moisture ?? null}
          raw={latest?.b.raw ?? null}
          minimum={data.configuration.minimum}
          target={data.configuration.target}
        />
        <section className="metric">
          <div className="metric-top">
            <span className="metric-icon water">
              <Droplets size={18} />
            </span>
            <span>Consumo no período</span>
          </div>
          <div className="single-value">
            {number(aCount || bCount ? (a + b) / 1000 : null, 3)}
            <span>L</span>
          </div>
          <p className="metric-label">Soma dos volumes registrados</p>
          <div className="water-split">
            <span>
              <i className="legend-dot" />A <strong>{number(aCount ? a / 1000 : null, 3)} L</strong>
            </span>
            <span>
              <i className="legend-dot blue" />B{' '}
              <strong>{number(bCount ? b / 1000 : null, 3)} L</strong>
            </span>
          </div>
        </section>
        <section className="metric">
          <div className="metric-top">
            <span className="metric-icon">
              <Gauge size={18} />
            </span>
            <span>Bomba da horta A</span>
          </div>
          <div className="single-value state-value">
            {latest
              ? stale
                ? 'Sem confirmação'
                : latest.pumpOn
                  ? 'Ligada'
                  : 'Desligada'
              : 'Aguardando'}
          </div>
          <p className="metric-label">
            {latest ? `Último estado: ${latest.state}` : 'O estado virá do dispositivo'}
          </p>
          <div className="metric-foot">
            <span>
              <Timer size={13} />
              {number(runtime, 0)} s no período
            </span>
            <small>{irrigationACount + bCount} irrigações registradas</small>
          </div>
        </section>
      </div>
      <div className="main-charts">
        <Panel
          title="Umidade ao longo do tempo"
          description="Índice relativo calibrado · não é umidade volumétrica"
          extra={<ChartLegend />}
        >
          <MoistureChart
            readings={data.readings}
            minimum={data.configuration.minimum}
            target={data.configuration.target}
          />
          <div className="chart-caption">
            Faixa configurada: {data.configuration.minimum}–{data.configuration.target}% ·{' '}
            {data.environment === 'simulation'
              ? 'referência de demonstração'
              : 'exige validação experimental por espécie e substrato'}
          </div>
        </Panel>
        <Panel
          title="Água utilizada"
          description="Consumo diário das duas hortas"
          extra={<span className="unit-label">Litros</span>}
        >
          <WaterChart water={data.water} />
          <div className="chart-caption">A: estimativa por tempo × vazão · B: registro manual</div>
        </Panel>
      </div>
      <div className="bottom-grid">
        <Panel
          title="Atividades recentes"
          description="Registros recebidos neste período"
          extra={
            canEdit && (
              <button className="text-button" onClick={onWater}>
                Registrar água
              </button>
            )
          }
        >
          {!data.water.length && !data.commands.length ? (
            <Empty title="O histórico começa com a primeira ação">
              Irrigações e confirmações do dispositivo aparecerão aqui.
            </Empty>
          ) : (
            <div className="activity-list">
              {[
                ...data.water.slice(0, 4).map((w) => ({
                  id: w.eventId,
                  time: w.occurredAt,
                  icon: <Droplets size={16} />,
                  title: `Horta ${w.garden} · ${number(w.volumeMl, 1)} mL`,
                  detail:
                    w.source === 'estimated'
                      ? 'Volume estimado por vazão de demonstração'
                      : `Informado por ${w.responsible}`,
                })),
                ...data.commands.slice(0, 3).map((c) => ({
                  id: c.commandId,
                  time: c.createdAt,
                  icon: <Activity size={16} />,
                  title: commandName(c.type),
                  detail: statusName(c.status),
                })),
              ]
                .sort((a, b) => b.time.localeCompare(a.time))
                .slice(0, 5)
                .map((item) => (
                  <div className="activity" key={item.id}>
                    <span className="activity-icon">{item.icon}</span>
                    <div>
                      <strong>{item.title}</strong>
                      <p>{item.detail}</p>
                    </div>
                    <time>{dateTime(item.time)}</time>
                  </div>
                ))}
            </div>
          )}
        </Panel>
        <section className="insight-panel">
          <FlaskConical size={23} />
          <span className="eyebrow">Comparação com evidências</span>
          <h2>
            {saving === null
              ? 'Uma boa pergunta precisa de bons dados.'
              : saving >= 0
                ? `${number(saving)}% menos água na horta A.`
                : `${number(Math.abs(saving))}% mais água na horta A.`}
          </h2>
          <p>
            {saving === null
              ? 'Registre o consumo das duas hortas no mesmo período para calcular a diferença.'
              : 'Diferença descritiva neste período. Confira lacunas, origem dos volumes e condições do experimento antes de concluir.'}
          </p>
          <div className="insight-note">
            <ShieldCheck size={16} />
            Nenhum método é vencedor por definição.
          </div>
        </section>
      </div>
    </>
  );
}
export function ChartLegend() {
  return (
    <div className="chart-legend">
      <span>
        <i className="legend-dot" />
        Automatizada
      </span>
      <span>
        <i className="legend-dot blue" />
        Tradicional
      </span>
    </div>
  );
}

export function Monitoring({ data }: PageProps) {
  return (
    <>
      <div className="two-columns">
        {(['a', 'b'] as const).map((g) => {
          const stats = moistureStats(
            data.readings,
            g,
            data.configuration.minimum,
            data.configuration.target,
          );
          return (
            <Panel
              key={g}
              title={`Horta ${g.toUpperCase()} · ${g === 'a' ? 'automatizada' : 'tradicional'}`}
              description="Estatísticas por amostra no período selecionado"
            >
              <div className="stat-row">
                <div>
                  <span>Média</span>
                  <strong>{number(stats?.mean)}%</strong>
                </div>
                <div>
                  <span>Mínima</span>
                  <strong>{number(stats?.min)}%</strong>
                </div>
                <div>
                  <span>Máxima</span>
                  <strong>{number(stats?.max)}%</strong>
                </div>
                <div>
                  <span>Amplitude</span>
                  <strong>{number(stats?.range)} pp</strong>
                </div>
              </div>
              <div className="panel-note">
                {number(stats?.count, 0)} amostras válidas · ADC atual:{' '}
                {number(data.latest?.[g].raw, 0)}
              </div>
            </Panel>
          );
        })}
      </div>
      <Panel title="Histórico das medições" extra={<ChartLegend />}>
        <MoistureChart
          readings={data.readings}
          minimum={data.configuration.minimum}
          target={data.configuration.target}
        />
      </Panel>
      <Panel
        title="Últimas leituras do período"
        description="Horários em America/Fortaleza · até 30 registros recentes"
      >
        <Table
          headers={['Data e hora', 'ADC · A', 'Índice · A', 'ADC · B', 'Índice · B', 'Controle']}
        >
          {data.readings
            .slice(-30)
            .reverse()
            .map((r) => (
              <tr key={r.readingId}>
                <td>{dateTime(r.measuredAt, true)}</td>
                <td>{number(r.a.raw, 0)}</td>
                <td>{number(r.a.moisture)}%</td>
                <td>{number(r.b.raw, 0)}</td>
                <td>{number(r.b.moisture)}%</td>
                <td>
                  <Tag kind={r.state === 'ERROR' ? 'danger' : ''}>{r.state}</Tag>
                </td>
              </tr>
            ))}
        </Table>
        {!data.readings.length && (
          <Empty title="Nenhuma leitura neste período">
            Ajuste o período ou inicie a simulação.
          </Empty>
        )}
      </Panel>
    </>
  );
}
function ConfigurationForm({
  config,
  disabled,
  pending,
  submit,
}: {
  config: Configuration;
  disabled: boolean;
  pending: boolean;
  submit: (input: CommandInput) => Promise<void>;
}) {
  const [value, setValue] = useState(config),
    [error, setError] = useState('');
  async function save(e: FormEvent) {
    e.preventDefault();
    const parsed = configurationSchema.safeParse(value);
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join(' '));
      return;
    }
    setError('');
    await submit({ type: 'CONFIG', payload: parsed.data });
  }
  return (
    <form className="config-form" onSubmit={(e) => void save(e)}>
      <fieldset disabled={disabled || pending}>
        <label className="switch-row">
          <div>
            <strong>Automação local</strong>
            <span>O dispositivo toma as decisões com suas próprias proteções.</span>
          </div>
          <input
            type="checkbox"
            checked={value.automatic}
            onChange={(e) => setValue({ ...value, automatic: e.target.checked })}
          />
        </label>
        <div className="form-grid">
          {(
            [
              ['minimum', 'Limite mínimo (%)', 5, 85],
              ['target', 'Meta de umidade (%)', 10, 95],
              ['pulseSeconds', 'Duração do pulso (s)', 1, 10],
              ['soakSeconds', 'Infiltração (s)', 10, 600],
              ['cooldownSeconds', 'Intervalo de segurança (s)', 10, 3600],
              ['maxRuntimeSeconds', 'Limite acumulado (s)', 10, 120],
              ['maxAttempts', 'Tentativas consecutivas', 1, 5],
            ] as const
          ).map(([key, label, min, max]) => (
            <label key={key}>
              {label}
              <input
                type="number"
                required
                min={min}
                max={max}
                value={value[key]}
                onChange={(e) => setValue({ ...value, [key]: e.target.valueAsNumber })}
              />
            </label>
          ))}
        </div>
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <div className="form-actions">
          <button className="button primary" type="submit">
            <Check size={16} />
            Solicitar configuração
          </button>
          <small>Só será aplicada após confirmação do dispositivo.</small>
        </div>
      </fieldset>
    </form>
  );
}
export function Irrigation(props: PageProps) {
  const { data, command, pending, canEdit, stale } = props;
  const sim = data.environment === 'simulation' || Boolean(data.device?.controlsEnabled);
  return (
    <>
      <div className="notice">
        <ShieldCheck size={19} />
        <p>
          O ESP32 decide localmente e respeita seus limites mesmo sem internet. O controle real
          permanece bloqueado até o provisionamento e a validação elétrica documentada. Calibre com
          a bomba direcionada a um recipiente seguro.
        </p>
      </div>
      <div className="two-columns irrigation-grid">
        <Panel title="Controle da bomba" description="Horta A · confirmação pela telemetria">
          <div className="pump-state">
            <span className={`pump-symbol ${data.latest?.pumpOn && !stale ? 'active' : ''}`}>
              <Droplets size={32} />
            </span>
            <div>
              <strong>
                {stale
                  ? 'Estado desatualizado'
                  : data.latest?.pumpOn
                    ? 'Bomba ligada'
                    : data.latest
                      ? 'Bomba desligada'
                      : 'Aguardando dados'}
              </strong>
              <p>{data.latest?.state ?? 'Sem confirmação do dispositivo'}</p>
            </div>
          </div>
          <div className="button-row">
            {data.latest?.fault && (
              <button
                className="button"
                disabled={!sim || !canEdit || pending || stale}
                onClick={() => void command({ type: 'RECOVER', payload: {} })}
              >
                Recuperar após inspeção
              </button>
            )}
            <button
              className="button primary"
              disabled={!sim || !canEdit || pending || stale}
              onClick={() =>
                void command({
                  type: 'MANUAL',
                  payload: { seconds: data.configuration.pulseSeconds },
                })
              }
            >
              <Play size={16} />
              Pulso de {data.configuration.pulseSeconds} s
            </button>
            <button
              className="button"
              disabled={!sim || !canEdit || pending}
              onClick={() => void command({ type: 'STOP', payload: {} })}
            >
              <Pause size={16} />
              Solicitar parada
            </button>
          </div>
          <p className="panel-note">
            O controle manual respeita o sensor, os intervalos e o limite acumulado. A parada remota
            exige conexão; os limites locais continuam ativos.
          </p>
        </Panel>
        <Panel title="Proteções da simulação">
          <div className="protection-list">
            {[
              'Bomba desligada na inicialização',
              'Sensor inválido interrompe o acionamento',
              'Histerese entre limite mínimo e meta',
              'Limites de duração e de tentativas',
              'Comandos autenticados, com validade de 15 s',
            ].map((t) => (
              <p key={t}>
                <ShieldCheck size={16} />
                {t}
              </p>
            ))}
          </div>
        </Panel>
      </div>
      <Panel
        title="Parâmetros da irrigação"
        description={
          sim
            ? 'Valores para demonstração, sem validade agronômica universal.'
            : 'Controle real exige validação física e calibração no dispositivo.'
        }
        extra={<SlidersHorizontal size={19} />}
      >
        <ConfigurationForm
          key={JSON.stringify(data.configuration)}
          config={data.configuration}
          disabled={!sim || !canEdit}
          pending={pending}
          submit={command}
        />
      </Panel>
      <Commands data={data} />
    </>
  );
}
export function Commands({ data }: { data: Snapshot }) {
  return (
    <Panel title="Comandos e confirmações">
      <Table headers={['Solicitado em', 'Comando', 'Estado', 'Resposta do dispositivo']}>
        {data.commands.map((c) => (
          <tr key={c.commandId}>
            <td>{dateTime(c.createdAt, true)}</td>
            <td>{commandName(c.type)}</td>
            <td>
              <Tag
                kind={
                  c.status === 'rejected' || c.status === 'expired'
                    ? 'amber'
                    : c.status === 'accepted'
                      ? 'green'
                      : ''
                }
              >
                {statusName(c.status)}
              </Tag>
            </td>
            <td>{c.message || 'Aguardando resposta'}</td>
          </tr>
        ))}
      </Table>
      {!data.commands.length && (
        <Empty title="Nenhum comando solicitado">
          Toda solicitação será registrada com sua confirmação ou expiração.
        </Empty>
      )}
    </Panel>
  );
}
export function Comparison({ data }: PageProps) {
  const totals = getSummary(data);
  const a = moistureStats(
      data.readings,
      'a',
      data.configuration.minimum,
      data.configuration.target,
    ),
    b = moistureStats(data.readings, 'b', data.configuration.minimum, data.configuration.target);
  return (
    <>
      <div className="comparison-intro">
        <span className="metric-icon">
          <FlaskConical size={24} />
        </span>
        <div>
          <h2>
            {totals.saving === null
              ? 'Ainda não é possível calcular a diferença.'
              : `Horta A: ${number(Math.abs(totals.saving))}% ${totals.saving < 0 ? 'a mais' : 'a menos'} de água registrada.`}
          </h2>
          <p>
            {data.environment === 'simulation'
              ? 'Demonstração matemática com dados sintéticos. Não é resultado científico.'
              : 'Resultado descritivo restrito aos registros disponíveis neste período.'}
          </p>
        </div>
      </div>
      <div className="notice">
        <AlertTriangle size={18} />
        <p>
          Registros de água podem estar incompletos. Faixas operacionais exigem validação
          experimental. Falhas de leitura e intervalos maiores que 90 s não são interpolados.
          Nenhuma significância estatística é presumida.
        </p>
      </div>
      <div className="main-charts">
        <Panel title="Evolução comparativa" extra={<ChartLegend />}>
          <MoistureChart
            readings={data.readings}
            minimum={data.configuration.minimum}
            target={data.configuration.target}
          />
        </Panel>
        <Panel title="Consumo por dia">
          <WaterChart water={data.water} />
        </Panel>
      </div>
      <Panel
        title="Mesma janela de observação"
        description="Índice relativo; estatísticas descritivas por amostra. Tempos calculados pela duração entre leituras válidas."
      >
        <Table headers={['Indicador', 'Horta A · automatizada', 'Horta B · tradicional']}>
          {[
            [
              'Consumo registrado',
              `${number(totals.aCount ? totals.a / 1000 : null, 3)} L (${totals.aCount} registros)`,
              `${number(totals.bCount ? totals.b / 1000 : null, 3)} L (${totals.bCount} registros)`,
            ],
            ['Média por amostra', `${number(a?.mean)}%`, `${number(b?.mean)}%`],
            [
              'Média ponderada pelo tempo válido',
              `${number(a?.timeMean)}%`,
              `${number(b?.timeMean)}%`,
            ],
            [
              'Desvio padrão ponderado pelo tempo',
              `${number(a?.timeDeviation)} pp`,
              `${number(b?.timeDeviation)} pp`,
            ],
            [
              'Cobertura da janela selecionada',
              `${number(((a?.seconds ?? 0) / ((Date.parse(data.window.to) - Date.parse(data.window.from)) / 1000)) * 100)}%`,
              `${number(((b?.seconds ?? 0) / ((Date.parse(data.window.to) - Date.parse(data.window.from)) / 1000)) * 100)}%`,
            ],
            [
              'Consumo médio por dia da janela',
              `${number(totals.aCount ? totals.a / 1000 / ((Date.parse(data.window.to) - Date.parse(data.window.from)) / 86400000) : null, 3)} L/dia`,
              `${number(totals.bCount ? totals.b / 1000 / ((Date.parse(data.window.to) - Date.parse(data.window.from)) / 86400000) : null, 3)} L/dia`,
            ],
            [
              'Irrigações registradas',
              String(data.irrigations.filter((e) => !e.calibration).length),
              String(totals.bCount),
            ],
            [
              'Intervenção humana registrada',
              `${number(data.logs.filter((l) => l.garden === 'A').reduce((sum, l) => sum + l.interventionMinutes, 0))} min`,
              `${number(data.logs.filter((l) => l.garden === 'B').reduce((sum, l) => sum + l.interventionMinutes, 0))} min`,
            ],
            [
              'Mínima / máxima',
              `${number(a?.min)} / ${number(a?.max)}%`,
              `${number(b?.min)} / ${number(b?.max)}%`,
            ],
            [
              'Desvio padrão populacional',
              `${number(a?.deviation)} pp`,
              `${number(b?.deviation)} pp`,
            ],
            ['Amplitude', `${number(a?.range)} pp`, `${number(b?.range)} pp`],
            [
              'Tempo observado válido',
              `${number((a?.seconds ?? 0) / 60)} min`,
              `${number((b?.seconds ?? 0) / 60)} min`,
            ],
            [
              'Dentro da faixa configurada',
              `${number((a?.within ?? 0) / 60)} min`,
              `${number((b?.within ?? 0) / 60)} min`,
            ],
            [
              'Abaixo da faixa',
              `${number((a?.below ?? 0) / 60)} min`,
              `${number((b?.below ?? 0) / 60)} min`,
            ],
            [
              'Acima da faixa',
              `${number((a?.above ?? 0) / 60)} min`,
              `${number((b?.above ?? 0) / 60)} min`,
            ],
            [
              'Lacunas entre amostras',
              `${number((a?.gaps ?? 0) / 60)} min`,
              `${number((b?.gaps ?? 0) / 60)} min`,
            ],
            [
              'Desenvolvimento das plantas',
              'Consultar diário por espécie',
              'Consultar diário por espécie',
            ],
          ].map((row) => (
            <tr key={row[0]}>
              {row.map((v, i) => (
                <td key={i}>{v}</td>
              ))}
            </tr>
          ))}
        </Table>
        <p className="panel-note">
          Economia (%) = ((tradicional − automatizado) / tradicional) × 100. Sem registros em ambas
          as hortas, ou com consumo tradicional zero, o resultado é indisponível. Ausência de
          registro não equivale a consumo zero.
        </p>
      </Panel>
    </>
  );
}
export function Water({ data, onWater, canEdit }: PageProps) {
  const [measurement, setMeasurement] = useState<{ eventId: string; revision: number } | null>(
    null,
  );
  const [volume, setVolume] = useState(''),
    [notes, setNotes] = useState(''),
    [error, setError] = useState(''),
    [saving, setSaving] = useState(false);
  async function saveMeasurement(e: FormEvent) {
    e.preventDefault();
    if (!measurement) return;
    setSaving(true);
    setError('');
    try {
      await api(`/data/water/${measurement.eventId}/measurement?environment=${data.environment}`, {
        volumeMl: Number(volume),
        notes,
        revision: measurement.revision,
      });
      setMeasurement(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível salvar.');
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <div className="two-columns">
        <Panel
          title="Consumo diário"
          description="Estimativas e volumes informados são identificados separadamente."
        >
          <WaterChart water={data.water} />
        </Panel>
        <Panel title="Como o volume é obtido" extra={<Beaker size={20} />}>
          <div className="method">
            <Tag kind="green">Horta A · estimativa</Tag>
            <h3>Vazão × tempo de funcionamento</h3>
            <p>
              Sem sensor de fluxo. No simulador, a vazão sintética é 8 mL/s. A calibração da bomba
              física deve ser registrada abaixo em Irrigação antes de estimar consumo real.
            </p>
            <Tag kind="blue">Horta B · registro manual</Tag>
            <h3>Volume informado pela equipe</h3>
            <p>
              Use um recipiente graduado e registre a data, o volume e o responsável por cada
              irrigação.
            </p>
            {canEdit && (
              <button className="button primary" onClick={onWater}>
                <Droplets size={16} />
                Registrar consumo
              </button>
            )}
          </div>
        </Panel>
      </div>
      <Panel
        title="Registros de consumo"
        description={`${data.water.length} registros no período · ${data.environment === 'simulation' ? 'todos pertencem ao ambiente simulado' : 'ambiente real'}`}
      >
        <Table
          headers={[
            'Data e hora',
            'Horta',
            'Volume',
            'Origem',
            'Responsável',
            'Observações',
            'Medição',
          ]}
        >
          {data.water.map((w) => (
            <tr key={w.eventId}>
              <td>{dateTime(w.occurredAt, true)}</td>
              <td>{w.garden}</td>
              <td>{number(w.volumeMl, 2)} mL</td>
              <td>
                <Tag kind={w.source === 'estimated' ? 'amber' : 'blue'}>
                  {w.source === 'estimated'
                    ? 'Estimado'
                    : w.source === 'measured'
                      ? 'Medido'
                      : 'Informado manualmente'}
                </Tag>
              </td>
              <td>{w.responsible}</td>
              <td>
                {w.notes || '—'}
                {w.purpose === 'calibration' && (
                  <Tag kind="amber">Ensaio · fora do consumo experimental</Tag>
                )}
              </td>
              <td>
                {canEdit && w.source === 'estimated' && w.purpose !== 'calibration' ? (
                  <button
                    className="text-button"
                    onClick={() => {
                      setMeasurement({ eventId: w.eventId, revision: w.revision ?? 0 });
                      setVolume('');
                      setNotes('');
                      setError('');
                    }}
                  >
                    Substituir por medição
                  </button>
                ) : (
                  '—'
                )}
              </td>
            </tr>
          ))}
        </Table>
        {measurement && (
          <form className="lab-form" onSubmit={(e) => void saveMeasurement(e)}>
            <h3>Substituir a estimativa deste evento</h3>
            <p>
              O volume medido será armazenado no mesmo evento, com revisão auditada. O volume
              anterior não será somado.
            </p>
            <div className="form-grid">
              <label>
                Volume efetivamente medido (mL)
                <input
                  required
                  type="number"
                  min="0.1"
                  max="100000"
                  step="0.1"
                  value={volume}
                  onChange={(e) => setVolume(e.target.value)}
                />
              </label>
              <label>
                Método e observações
                <input
                  required
                  minLength={5}
                  maxLength={1000}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </label>
            </div>
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <div className="button-row">
              <button className="button primary" disabled={saving}>
                Salvar medição
              </button>
              <button
                className="button"
                type="button"
                disabled={saving}
                onClick={() => setMeasurement(null)}
              >
                Cancelar
              </button>
            </div>
          </form>
        )}
        {!data.water.length && (
          <Empty title="Nenhum consumo registrado">
            O primeiro registro dará início ao histórico de água.
          </Empty>
        )}
      </Panel>
    </>
  );
}
export function Diagnosis(props: PageProps) {
  const { data, stale, command, canEdit, pending } = props;
  return (
    <>
      <div className="two-columns">
        <Panel
          title="Dispositivo"
          description={
            data.environment === 'simulation'
              ? 'Simulador do ESP32 · sem hardware conectado'
              : 'ESP32 físico · integração ainda não validada'
          }
        >
          <dl className="definition-list">
            <div>
              <dt>Identificador</dt>
              <dd>{data.device?.deviceId ?? 'Não provisionado'}</dd>
            </div>
            <div>
              <dt>Comunicação</dt>
              <dd>{!data.latest ? 'Aguardando' : stale ? 'Desatualizada' : 'Recebendo dados'}</dd>
            </div>
            <div>
              <dt>Último contato</dt>
              <dd>{dateTime(data.device?.lastSeenAt, true)}</dd>
            </div>
            <div>
              <dt>Última medição</dt>
              <dd>{dateTime(data.latest?.measuredAt, true)}</dd>
            </div>
            <div>
              <dt>Versão</dt>
              <dd>{data.device?.firmwareVersion ?? '—'}</dd>
            </div>
            <div>
              <dt>Estado local</dt>
              <dd>{data.latest?.state ?? '—'}</dd>
            </div>
            <div>
              <dt>Código de falha</dt>
              <dd>{data.latest?.fault ?? 'Nenhum recebido'}</dd>
            </div>
            <div>
              <dt>Eventos sem UTC</dt>
              <dd>{data.unplacedCount} · preservados, fora das comparações por período</dd>
            </div>
          </dl>
        </Panel>
        <Panel
          title="Cenários de teste"
          description="Afetam exclusivamente o simulador; todos os comandos são auditados."
        >
          <div className="diagnostic-actions">
            {(
              [
                ['DISCONNECT', <WifiOff size={18} />, 'Desconectar por 45 s'],
                ['SENSOR_FAILURE', <AlertTriangle size={18} />, 'Simular falha no sensor A'],
                ['RECOVER', <Check size={18} />, 'Restaurar sensor A'],
              ] as const
            ).map(([type, icon, title]) => (
              <button
                key={type}
                className="button"
                disabled={!canEdit || pending || data.environment !== 'simulation'}
                onClick={() => void command({ type, payload: {} })}
              >
                {icon}
                {title}
              </button>
            ))}
            <button
              className="button primary"
              disabled={!canEdit || pending || data.environment !== 'simulation'}
              onClick={() => void command({ type: 'START_DEMO', payload: { historyHours: 0 } })}
            >
              <Play size={18} />
              Iniciar sem gerar histórico
            </button>
          </div>
          <p className="panel-note">
            O limite acumulado não é zerado por recuperação remota. Ao atingi-lo, inspecione e
            reinicie localmente o processo do simulador.
          </p>
        </Panel>
      </div>
      <Commands data={data} />
    </>
  );
}
export function Presentation({ data, stale }: PageProps) {
  const [step, setStep] = useState(0),
    totals = getSummary(data);
  const steps = [
    [
      'O sensor observa o solo',
      'O ESP32 lê o sensor capacitivo e filtra pequenas oscilações. O valor é convertido em um índice relativo usando referências de solo seco e úmido.',
    ],
    [
      'O dispositivo decide',
      'A leitura válida é comparada à faixa configurada para a espécie e o substrato. Sem necessidade de irrigação, a bomba permanece desligada.',
    ],
    [
      'A bomba fornece um pulso',
      'Quando necessário e seguro, a bomba funciona por poucos segundos. O volume é estimado pela vazão calibrada multiplicada pelo tempo.',
    ],
    [
      'O solo absorve a água',
      'A bomba desliga e o ESP32 aguarda a infiltração. Depois, mede novamente. Sensor inválido ou limite atingido mantém a bomba desligada.',
    ],
  ];
  return (
    <>
      <div className="presentation-heading">
        <Tag kind={data.environment === 'simulation' ? 'amber' : 'green'}>
          {data.environment === 'simulation'
            ? 'DEMONSTRAÇÃO · DADOS SIMULADOS'
            : 'EXPERIMENTO · DADOS REAIS'}
        </Tag>
        <h1>Duas hortas. Uma investigação.</h1>
        <p>Como a forma de irrigar influencia a umidade do solo e o uso da água?</p>
        <p>
          <Tag kind={stale ? 'amber' : 'green'}>
            {stale ? 'Comunicação desatualizada' : 'Dispositivo comunicando'}
          </Tag>{' '}
          · última medição: {dateTime(data.latest?.measuredAt, true)}
        </p>
      </div>
      <div className="two-columns presentation-gardens">
        {(['A', 'B'] as const).map((g) => (
          <section className={`presentation-garden ${g === 'B' ? 'blue' : ''}`} key={g}>
            <div className="presentation-garden-title">
              <Leaf size={24} />
              <h2>Horta {g}</h2>
              <Tag>{g === 'A' ? 'Irrigação automatizada' : 'Irrigação tradicional'}</Tag>
            </div>
            <div className="presentation-number">
              {number(g === 'A' ? data.latest?.a.moisture : data.latest?.b.moisture)}
              <span>%</span>
            </div>
            <p>Índice relativo de umidade</p>
            <div className="presentation-detail">
              <span>
                Água registrada
                <strong>
                  {number(
                    (g === 'A' ? totals.aCount : totals.bCount)
                      ? (g === 'A' ? totals.a : totals.b) / 1000
                      : null,
                    3,
                  )}{' '}
                  L
                </strong>
              </span>
              <span>
                {g === 'A' ? 'Estado da bomba' : 'Irrigação'}
                <strong>
                  {g === 'A'
                    ? stale
                      ? 'Desatualizado'
                      : data.latest
                        ? data.latest.pumpOn
                          ? 'Ligada'
                          : 'Desligada'
                        : 'Aguardando'
                    : 'Manual'}
                </strong>
              </span>
            </div>
          </section>
        ))}
      </div>
      <div className="presentation-result">
        <FlaskConical size={24} />
        <p>
          {totals.saving === null
            ? 'Precisamos de registros de água nas duas hortas para comparar o consumo.'
            : `A horta A registrou ${number(Math.abs(totals.saving))}% ${totals.saving < 0 ? 'mais' : 'menos'} água neste período.`}
          <small>
            {data.environment === 'simulation'
              ? 'Esta simulação não comprova uma hipótese científica.'
              : 'Diferença descritiva. As conclusões dependem das condições e da completude dos dados.'}
          </small>
        </p>
      </div>
      <Panel title="O que estamos observando" extra={<ChartLegend />}>
        <MoistureChart
          readings={data.readings}
          minimum={data.configuration.minimum}
          target={data.configuration.target}
        />
        <div className="chart-caption">
          {data.readings.filter((r) => r.a.moisture !== null && r.b.moisture !== null).length} pares
          de leituras válidas exibidos · {dateTime(data.readings[0]?.measuredAt, true)} a{' '}
          {dateTime(data.readings.at(-1)?.measuredAt, true)}
        </div>
      </Panel>
      <Panel
        title="Como o ESP32 toma uma decisão"
        description="Explore as etapas do controle local. Esta interação é somente explicativa."
      >
        <div className="decision-tabs">
          {steps.map(([title], i) => (
            <button key={title} className={step === i ? 'selected' : ''} onClick={() => setStep(i)}>
              <span>{i + 1}</span>
              {title}
            </button>
          ))}
        </div>
        <div className="decision-detail">
          <Beaker size={32} />
          <div>
            <h3>{steps[step][0]}</h3>
            <p>{steps[step][1]}</p>
          </div>
        </div>
      </Panel>
      <Panel title="O que este experimento pode nos dizer">
        <p className="lab-form">
          Resultados preliminares: uma horta por método e um período curto de coleta. O índice de
          umidade é relativo ao sensor e ao substrato. O volume automático é estimado por vazão
          calibrada; registros manuais podem estar incompletos. Lacunas não são consideradas
          períodos de umidade adequada. Diferenças não estabelecem superioridade geral nem
          significância estatística.
        </p>
      </Panel>
    </>
  );
}
