import { useEffect, useState, type FormEvent } from 'react';
import { Beaker, Download, Edit3, History, Plus, Printer, Save } from 'lucide-react';
import { logSchema, type ExperimentalLog, type Snapshot } from '../../shared/src/contracts';
import { api } from './api';
import { dateTime, localDateTime, number, fortalezaToUtc } from './format';
import { Empty, Panel, Tag } from './ui';
import { Comparison, type PageProps } from './Pages';

export function Calibrations({ data, canEdit, pending, command }: PageProps) {
  const [garden, setGarden] = useState<'A' | 'B'>('A'),
    [dry, setDry] = useState(''),
    [wet, setWet] = useState(''),
    [conditions, setConditions] = useState('');
  const [volumes, setVolumes] = useState<Record<string, string>>({}),
    [flowConditions, setFlowConditions] = useState(''),
    [error, setError] = useState('');
  const tests = data.irrigations.filter((e) => e.calibration).slice(0, 10);
  const trials = tests
    .filter((e) => Number(volumes[e.eventId]) > 0)
    .map((e) => ({
      eventId: e.eventId,
      volumeMl: Number(volumes[e.eventId]),
      runtimeSeconds: e.runtimeSeconds,
    }));
  const average = trials.length
    ? trials.reduce((sum, t) => sum + t.volumeMl / t.runtimeSeconds, 0) / trials.length
    : null;
  async function sensor(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (Math.abs(Number(dry) - Number(wet)) < 100) {
      setError('Referências precisam diferir em pelo menos 100 unidades ADC.');
      return;
    }
    await command({
      type: 'CALIBRATE_SENSOR',
      payload: { garden, dry: Number(dry), wet: Number(wet), conditions },
    });
  }
  return (
    <div className="two-columns">
      <Panel
        title="Calibração individual dos sensores"
        description="Use solo seco e solo úmido do substrato real. A referência não mede umidade volumétrica."
      >
        <form className="lab-form" onSubmit={(e) => void sensor(e)}>
          <fieldset disabled={!canEdit || pending || !data.device}>
            <div className="form-grid">
              <label>
                Sensor / horta
                <select value={garden} onChange={(e) => setGarden(e.target.value as 'A' | 'B')}>
                  <option>A</option>
                  <option>B</option>
                </select>
              </label>
              <div className="live-adc">
                ADC recebido
                <strong>
                  {number(garden === 'A' ? data.latest?.a.raw : data.latest?.b.raw, 0)}
                </strong>
              </div>
              <label>
                ADC de solo seco
                <input
                  type="number"
                  required
                  min={1}
                  max={4094}
                  value={dry}
                  onChange={(e) => setDry(e.target.value)}
                />
              </label>
              <label>
                ADC de solo úmido
                <input
                  type="number"
                  required
                  min={1}
                  max={4094}
                  value={wet}
                  onChange={(e) => setWet(e.target.value)}
                />
              </label>
            </div>
            <label>
              Substrato e condições
              <textarea
                required
                minLength={5}
                maxLength={500}
                value={conditions}
                onChange={(e) => setConditions(e.target.value)}
                placeholder="Descreva como as referências foram obtidas."
              />
            </label>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button className="button primary">
              <Save size={16} />
              Enviar calibração
            </button>
          </fieldset>
        </form>
        <div className="calibration-history">
          {data.calibrations
            .filter((c) => c.kind === 'sensor')
            .slice(0, 4)
            .map((c) => (
              <p key={c._id}>
                <Tag>Sensor {c.garden}</Tag>Seco {c.dry} · úmido {c.wet}
                <small>
                  {dateTime(c.calibratedAt, true)} · {c.conditions}
                </small>
              </p>
            ))}
        </div>
      </Panel>
      <Panel
        title="Calibração da vazão"
        description="Colete cada pulso em recipiente graduado com o circuito hidráulico montado."
      >
        <div className="lab-form">
          <p>
            Primeiro calibre o sensor A. Direcione a saída ao recipiente, sem aplicar esta água na
            horta.
          </p>
          <button
            className="button"
            disabled={
              !canEdit ||
              pending ||
              !data.latest ||
              (data.environment === 'real' && !data.device?.controlsEnabled)
            }
            onClick={() =>
              void command({
                type: 'MANUAL',
                payload: { seconds: data.configuration.pulseSeconds, calibration: true },
              })
            }
          >
            <Beaker size={16} />
            Solicitar ensaio de {data.configuration.pulseSeconds} s
          </button>
          <p>
            Aguarde o evento confirmado abaixo e informe o volume realmente coletado. Os ensaios não
            entram no consumo experimental.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (average !== null)
                void command({
                  type: 'CALIBRATE_FLOW',
                  payload: { flowMlPerSecond: average, conditions: flowConditions, trials },
                });
            }}
          >
            <fieldset disabled={!canEdit || pending}>
              {tests.map((t) => (
                <label key={t.eventId}>
                  {dateTime(t.occurredAt)} · duração confirmada {number(t.runtimeSeconds, 2)} s ·
                  volume coletado (mL)
                  <input
                    type="number"
                    min="0.1"
                    max="100000"
                    step="0.1"
                    value={volumes[t.eventId] || ''}
                    onChange={(e) => setVolumes({ ...volumes, [t.eventId]: e.target.value })}
                  />
                </label>
              ))}
              {!tests.length && <p>Nenhum ensaio confirmado ainda.</p>}
              <label>
                Condições hidráulicas
                <textarea
                  required
                  minLength={5}
                  maxLength={500}
                  value={flowConditions}
                  onChange={(e) => setFlowConditions(e.target.value)}
                  placeholder="Altura do reservatório, mangueira, distribuição e tensão."
                />
              </label>
              <div className="flow-result">
                Vazão média: <strong>{number(average, 3)} mL/s</strong>
              </div>
              <button className="button primary" disabled={average === null}>
                <Save size={16} />
                Enviar média ao dispositivo
              </button>
            </fieldset>
          </form>
        </div>
        <div className="calibration-history">
          {data.calibrations
            .filter((c) => c.kind === 'flow')
            .slice(0, 2)
            .map((c) => (
              <p key={c._id}>
                Vazão confirmada: {number(c.flowMlPerSecond, 3)} mL/s
                <small>
                  {dateTime(c.calibratedAt, true)} · {c.conditions}
                </small>
              </p>
            ))}
        </div>
      </Panel>
    </div>
  );
}
const blankEntry = () => ({
  occurredAt: new Date().toISOString(),
  garden: 'A' as const,
  responsible: '',
  species: 'rúcula' as const,
  activity: 'Observação',
  germinationObserved: false,
  germinatedCount: null,
  heightCm: null,
  leafCount: null,
  visualCondition: '',
  volumeMl: null,
  interventionMinutes: 0,
  notes: '',
});
export function Diary({ data, canEdit, refresh }: PageProps & { refresh: () => Promise<void> }) {
  const [garden, setGarden] = useState('all'),
    [species, setSpecies] = useState('all'),
    [editing, setEditing] = useState<ExperimentalLog | null>(null);
  const [open, setOpen] = useState(false),
    [entry, setEntry] = useState<ReturnType<typeof logSchema.parse>>(blankEntry),
    [at, setAt] = useState(localDateTime);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [history, setHistory] = useState<
      { createdAt: string; action: string; actor: string; details?: { revision: number } }[] | null
    >(null);
  const records = data.logs.filter(
    (l) =>
      (garden === 'all' || l.garden === garden) && (species === 'all' || l.species === species),
  );
  function edit(log: ExperimentalLog) {
    setEditing(log);
    setEntry(
      logSchema.parse(
        Object.fromEntries(
          Object.keys(logSchema.shape).map((k) => [k, log[k as keyof ExperimentalLog]]),
        ),
      ),
    );
    setAt(new Date(Date.parse(log.occurredAt) - 3 * 3600000).toISOString().slice(0, 16));
    setOpen(true);
    setError('');
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const value = logSchema.parse({
        ...entry,
        occurredAt: new Date(`${at}:00-03:00`).toISOString(),
      });
      await api(
        `/data/logs${editing ? `/${editing._id}` : ''}?environment=${data.environment}`,
        editing ? { revision: editing.revision, entry: value } : value,
      );
      setOpen(false);
      setEditing(null);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falha ao salvar.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Panel
        title="Caderno de campo"
        description="Rúcula e coentro · observações, germinação e intervenções"
        extra={
          canEdit && (
            <button
              className="button primary"
              onClick={() => {
                setEditing(null);
                setEntry(blankEntry());
                setAt(localDateTime());
                setOpen((v) => !v);
              }}
            >
              <Plus size={16} />
              Nova observação
            </button>
          )
        }
      >
        <div className="diary-filters">
          <label>
            Horta
            <select value={garden} onChange={(e) => setGarden(e.target.value)}>
              <option value="all">Todas</option>
              <option>A</option>
              <option>B</option>
            </select>
          </label>
          <label>
            Espécie
            <select value={species} onChange={(e) => setSpecies(e.target.value)}>
              <option value="all">Todas</option>
              <option>rúcula</option>
              <option>coentro</option>
            </select>
          </label>
        </div>
        {open && canEdit && (
          <form className="lab-form diary-form" onSubmit={(e) => void save(e)}>
            <h3>{editing ? 'Editar observação' : 'Registrar observação'}</h3>
            <fieldset disabled={busy}>
              <div className="form-grid">
                <label>
                  Data e hora (Fortaleza)
                  <input
                    type="datetime-local"
                    required
                    value={at}
                    onChange={(e) => setAt(e.target.value)}
                  />
                </label>
                <label>
                  Horta
                  <select
                    value={entry.garden}
                    onChange={(e) => setEntry({ ...entry, garden: e.target.value as 'A' | 'B' })}
                  >
                    <option>A</option>
                    <option>B</option>
                  </select>
                </label>
                <label>
                  Espécie
                  <select
                    value={entry.species}
                    onChange={(e) =>
                      setEntry({ ...entry, species: e.target.value as 'rúcula' | 'coentro' })
                    }
                  >
                    <option>rúcula</option>
                    <option>coentro</option>
                  </select>
                </label>
                <label>
                  Responsável
                  <input
                    required
                    minLength={2}
                    maxLength={100}
                    value={entry.responsible}
                    onChange={(e) => setEntry({ ...entry, responsible: e.target.value })}
                  />
                </label>
                <label>
                  Atividade / intervenção
                  <input
                    required
                    minLength={2}
                    maxLength={100}
                    value={entry.activity}
                    onChange={(e) => setEntry({ ...entry, activity: e.target.value })}
                  />
                </label>
                <label>
                  Intervenção humana (min)
                  <input
                    type="number"
                    required
                    min={0}
                    max={1440}
                    step="0.1"
                    value={entry.interventionMinutes}
                    onChange={(e) =>
                      setEntry({ ...entry, interventionMinutes: Number(e.target.value) })
                    }
                  />
                </label>
                {(
                  [
                    ['germinatedCount', 'Plantas germinadas', 10000],
                    ['heightCm', 'Altura (cm)', 300],
                    ['leafCount', 'Quantidade de folhas', 1000],
                    ['volumeMl', 'Água aplicada (mL) · informativo', 100000],
                  ] as const
                ).map(([key, label, max]) => (
                  <label key={key}>
                    {label}
                    <input
                      type="number"
                      min="0"
                      max={max}
                      step={key === 'heightCm' || key === 'volumeMl' ? '0.1' : '1'}
                      value={entry[key] ?? ''}
                      onChange={(e) =>
                        setEntry({
                          ...entry,
                          [key]: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                    />
                  </label>
                ))}
              </div>
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={entry.germinationObserved}
                  onChange={(e) => setEntry({ ...entry, germinationObserved: e.target.checked })}
                />
                Germinação observada
              </label>
              <label>
                Condição visual
                <textarea
                  maxLength={500}
                  value={entry.visualCondition}
                  onChange={(e) => setEntry({ ...entry, visualCondition: e.target.value })}
                />
              </label>
              <label>
                Observações
                <textarea
                  maxLength={2000}
                  value={entry.notes}
                  onChange={(e) => setEntry({ ...entry, notes: e.target.value })}
                />
              </label>
              <p>
                O volume do diário é descritivo e não altera os registros de consumo. Use “Registrar
                água” para contabilizá-lo uma única vez.
              </p>
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              <div className="button-row">
                <button className="button primary">
                  <Save size={16} />
                  Salvar observação
                </button>
                <button type="button" className="button" onClick={() => setOpen(false)}>
                  Cancelar
                </button>
              </div>
            </fieldset>
          </form>
        )}
        {!records.length ? (
          <Empty title="Nenhuma observação no período">
            Registre o desenvolvimento das plantas sem confundir observação com resultado
            conclusivo.
          </Empty>
        ) : (
          <div className="diary-list">
            {records.map((l) => (
              <article key={l._id}>
                <div className="diary-entry-heading">
                  <Tag kind={l.garden === 'A' ? 'green' : 'blue'}>
                    Horta {l.garden} · {l.species}
                  </Tag>
                  <time>{dateTime(l.occurredAt, true)}</time>
                </div>
                <h3>{l.activity}</h3>
                <p>{l.visualCondition || 'Condição visual não informada.'}</p>
                <p>{l.notes}</p>
                <div className="diary-facts">
                  <span>Germinação: {l.germinationObserved ? 'observada' : 'não observada'}</span>
                  <span>{number(l.germinatedCount, 0)} plantas</span>
                  <span>{number(l.heightCm)} cm</span>
                  <span>{number(l.leafCount, 0)} folhas</span>
                  <span>{number(l.interventionMinutes)} min de intervenção</span>
                </div>
                <div className="diary-entry-footer">
                  <span>
                    {l.responsible} · revisão {l.revision}
                  </span>
                  {canEdit && (
                    <button className="text-button" onClick={() => edit(l)}>
                      <Edit3 size={14} />
                      Editar
                    </button>
                  )}
                  <button
                    className="text-button"
                    onClick={() => {
                      void api<typeof history>(
                        `/data/logs/${l._id}/history?environment=${data.environment}`,
                      )
                        .then(setHistory)
                        .catch(() => setError('Falha ao buscar histórico.'));
                    }}
                  >
                    <History size={14} />
                    Histórico
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
        {history && (
          <div className="lab-form">
            <h3>Histórico auditado</h3>
            {history.map((h, i) => (
              <p key={i}>
                {dateTime(h.createdAt, true)} ·{' '}
                {h.action === 'log.created' ? 'Registro criado' : 'Registro editado'} · revisão{' '}
                {h.details?.revision ?? 0} · usuário {h.actor}
              </p>
            ))}
            <button className="text-button" onClick={() => setHistory(null)}>
              Fechar histórico
            </button>
          </div>
        )}
      </Panel>
    </>
  );
}
type ExperimentData = {
  experiment: {
    name: string;
    objective: string;
    hypothesis: string;
    methodology: string;
    controlledVariables: string[];
    startedAt: string;
  } | null;
  gardens: {
    gardenId: 'A' | 'B';
    species: string;
    dimensions?: string;
    soilComposition?: string;
    sunExposure?: string;
    initialMoisture?: number | null;
  }[];
};
export function ExperimentSettings({
  environment,
  canEdit,
}: {
  environment: Snapshot['environment'];
  canEdit: boolean;
}) {
  const [value, setValue] = useState<ExperimentData | null>(null),
    [error, setError] = useState(''),
    [saved, setSaved] = useState(false);
  const [startAt, setStartAt] = useState('');
  useEffect(() => {
    void api<ExperimentData>(`/data/experiment?environment=${environment}`)
      .then((result) => {
        setValue(result);
        setStartAt(
          result.experiment?.startedAt
            ? new Date(Date.parse(result.experiment.startedAt) - 3 * 3600000)
                .toISOString()
                .slice(0, 16)
            : '',
        );
      })
      .catch(() => setError('Não foi possível carregar as condições iniciais.'));
  }, [environment]);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!value) return;
    try {
      const experiment = value.experiment;
      await api(`/data/experiment?environment=${environment}`, {
        name: experiment?.name ?? 'AgroSense · rúcula e coentro',
        objective: experiment?.objective ?? 'Comparar umidade, água e intervenção humana.',
        hypothesis:
          experiment?.hypothesis ??
          'A automação pode alterar estabilidade e consumo; hipótese a testar.',
        methodology:
          experiment?.methodology ??
          'Duas hortas em caixas de madeira revestidas com lona; terra preparada e palha de arroz.',
        controlledVariables: experiment?.controlledVariables ?? [],
        startedAt: fortalezaToUtc(startAt),
        gardens: value.gardens.map((g) => ({
          gardenId: g.gardenId,
          species: g.species || 'Rúcula e coentro',
          dimensions: g.dimensions || '',
          soilComposition: g.soilComposition || 'Terra preparada com palha de arroz',
          sunExposure: g.sunExposure || '',
          initialMoisture: g.initialMoisture ?? null,
        })),
      });
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao salvar.');
    }
  }
  return (
    <Panel
      title="Condições iniciais do experimento"
      description="Preencha o que foi observado. Campos vazios continuam identificados como não informados."
    >
      {error && (
        <p role="alert" className="form-error lab-form">
          {error}
        </p>
      )}
      {value && (
        <form className="lab-form" onSubmit={(e) => void save(e)}>
          <fieldset disabled={!canEdit}>
            {(['name', 'objective', 'hypothesis', 'methodology'] as const).map((field) => (
              <label key={field}>
                {
                  {
                    name: 'Nome do experimento',
                    objective: 'Objetivo',
                    hypothesis: 'Hipótese',
                    methodology: 'Metodologia',
                  }[field]
                }
                <textarea
                  required
                  maxLength={field === 'methodology' ? 3000 : field === 'name' ? 150 : 2000}
                  value={value.experiment?.[field] ?? ''}
                  onChange={(e) =>
                    setValue({
                      ...value,
                      experiment: {
                        name: 'AgroSense · rúcula e coentro',
                        objective: 'Comparar umidade, água e intervenção humana.',
                        hypothesis:
                          'A automação pode alterar estabilidade e consumo; hipótese a testar.',
                        methodology:
                          'Duas hortas em caixas de madeira revestidas com lona; terra preparada e palha de arroz.',
                        controlledVariables: [],
                        startedAt: new Date().toISOString(),
                        ...value.experiment,
                        [field]: e.target.value,
                      },
                    })
                  }
                />
              </label>
            ))}
            <label>
              Início da coleta (Fortaleza)
              <input
                type="datetime-local"
                required
                value={startAt}
                onChange={(e) => setStartAt(e.target.value)}
              />
            </label>
            {value.gardens.map((g, index) => (
              <div key={g.gardenId}>
                <h3>Horta {g.gardenId}</h3>
                <div className="form-grid">
                  {(
                    [
                      ['species', 'Espécies cultivadas'],
                      ['dimensions', 'Dimensões da caixa'],
                      ['soilComposition', 'Composição do solo'],
                      ['sunExposure', 'Exposição solar'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key}>
                      {label}
                      <input
                        maxLength={key === 'species' ? 150 : key === 'dimensions' ? 200 : 500}
                        value={g[key] ?? ''}
                        onChange={(e) =>
                          setValue({
                            ...value,
                            gardens: value.gardens.map((item, i) =>
                              i === index ? { ...item, [key]: e.target.value } : item,
                            ),
                          })
                        }
                      />
                    </label>
                  ))}
                  <label>
                    Índice inicial (%) · apenas se medido
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.1"
                      value={g.initialMoisture ?? ''}
                      onChange={(e) =>
                        setValue({
                          ...value,
                          gardens: value.gardens.map((item, i) =>
                            i === index
                              ? {
                                  ...item,
                                  initialMoisture:
                                    e.target.value === '' ? null : Number(e.target.value),
                                }
                              : item,
                          ),
                        })
                      }
                    />
                  </label>
                </div>
              </div>
            ))}
            <button className="button primary">
              <Save size={16} />
              Salvar condições
            </button>
            {saved && <p role="status">Condições registradas com auditoria.</p>}
          </fieldset>
        </form>
      )}
    </Panel>
  );
}
export function Reports(props: PageProps) {
  const { data } = props;
  const [experiment, setExperiment] = useState<ExperimentData | null>(null);
  useEffect(() => {
    void api<ExperimentData>(`/data/experiment?environment=${data.environment}`)
      .then(setExperiment)
      .catch(() => {});
  }, [data.environment]);
  const query = new URLSearchParams({
    environment: data.environment,
    from: data.window.from,
    to: data.window.to,
  });
  return (
    <>
      <Panel
        title="Exportar dados científicos"
        description="CSV com ambiente explícito, identificadores e horários UTC. Mais de 100.000 registros exigem dividir a janela."
      >
        <div className="export-actions">
          {(
            [
              ['readings', 'Leituras brutas'],
              ['irrigations', 'Irrigações'],
              ['water', 'Consumo de água'],
              ['comparison', 'Comparação'],
              ['logs', 'Diário'],
            ] as const
          ).map(([kind, label]) => (
            <a className="button" key={kind} href={`/api/data/export/${kind}?${query}`}>
              <Download size={16} />
              {label} · CSV
            </a>
          ))}
        </div>
      </Panel>
      <section className="scientific-report">
        <div className="report-title">
          <div>
            <Tag kind={data.environment === 'simulation' ? 'amber' : 'green'}>
              {data.environment === 'simulation'
                ? 'SIMULAÇÃO · SEM VALIDADE CIENTÍFICA'
                : 'RESULTADOS PRELIMINARES'}
            </Tag>
            <h2>AgroSense · Relatório experimental</h2>
            <p>
              {dateTime(data.window.from, true)} a {dateTime(data.window.to, true)}
            </p>
          </div>
          <button className="button" onClick={() => window.print()}>
            <Printer size={16} />
            Imprimir / salvar PDF
          </button>
        </div>
        <Panel title="Objetivo, hipótese e metodologia">
          <div className="lab-form">
            <h3>Objetivo</h3>
            <p>
              {experiment?.experiment?.objective ||
                'Investigar a estabilidade da umidade, o consumo de água e a intervenção humana em duas formas de irrigação.'}
            </p>
            <h3>Hipótese</h3>
            <p>
              {experiment?.experiment?.hypothesis ||
                'A automação pode alterar a estabilidade e o consumo. A hipótese permanece em avaliação.'}
            </p>
            <h3>Metodologia</h3>
            <p>
              {experiment?.experiment?.methodology ||
                'Duas hortas com rúcula e coentro, em caixas de madeira revestidas com lona, terra preparada e palha de arroz. Um ESP32 monitora ambas e automatiza somente a horta A. Volumes automáticos são estimados por vazão calibrada; os tradicionais são informados pela equipe.'}
            </p>
            <h3>Condições e variáveis controladas</h3>
            <p>
              Registrar dimensões, substrato, exposição solar, espécies, quantidade de plantas,
              método de medição e umidade inicial em Configurações. As condições devem ser
              comparáveis; valores ausentes não são presumidos.
            </p>
            {experiment?.gardens.map((g) => (
              <p key={g.gardenId}>
                <strong>Horta {g.gardenId}:</strong> {g.species || 'Espécies não informadas'} ·
                dimensões: {g.dimensions || 'não informadas'} · solo:{' '}
                {g.soilComposition || 'não informado'} · sol: {g.sunExposure || 'não informado'} ·
                índice inicial: {number(g.initialMoisture)}%
              </p>
            ))}
          </div>
        </Panel>
        <Comparison {...props} />
        <Panel title="Limitações e conclusões">
          <div className="lab-form">
            <p>
              Apenas uma unidade por método e período curto de observação. Diferenças não
              estabelecem causalidade nem significância estatística. A calibração é relativa ao
              sensor e ao substrato. A vazão depende da tensão e da montagem hidráulica. Lacunas de
              comunicação reduzem a cobertura. Consumo ausente não equivale a zero.
            </p>
            <p>
              {data.environment === 'simulation'
                ? 'Os dados exibidos são sintéticos. Nenhuma conclusão sobre economia real, plantas ou desempenho físico pode ser obtida desta demonstração.'
                : 'Os resultados disponíveis são preliminares e descritivos. A hipótese exige análise das condições controladas, completude dos registros e observações das plantas antes de qualquer conclusão.'}
            </p>
          </div>
        </Panel>
      </section>
    </>
  );
}
