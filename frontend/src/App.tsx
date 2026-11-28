import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  Cpu,
  Droplets,
  FileText,
  FlaskConical,
  LayoutDashboard,
  Leaf,
  LogOut,
  Maximize2,
  Menu,
  Monitor,
  Moon,
  Plus,
  Radio,
  Settings,
  ShieldCheck,
  Sprout,
  Sun,
  X,
} from 'lucide-react';
import type { CommandInput, Environment, UserView } from '../../shared/src/contracts';
import { api, ApiError, setCsrf } from './api';
import {
  Comparison,
  Diagnosis,
  Irrigation,
  Monitoring,
  Overview,
  Presentation,
  Water,
  type PageProps,
} from './Pages';
import { DeviceState, Panel, Tag } from './ui';
import { dateTime, localDateTime } from './format';
import { useData, type Period } from './useData';
import { Calibrations, Diary, ExperimentSettings, Reports } from './LabPages';

type SessionView = { user: UserView; csrfToken: string };
type Page =
  | 'overview'
  | 'monitoring'
  | 'irrigation'
  | 'comparison'
  | 'water'
  | 'diary'
  | 'reports'
  | 'settings'
  | 'diagnosis'
  | 'presentation';
const navigation = [
  ['overview', 'Visão geral', LayoutDashboard],
  ['monitoring', 'Monitoramento', Activity],
  ['irrigation', 'Irrigação', Sprout],
  ['comparison', 'Comparação científica', FlaskConical],
  ['water', 'Consumo de água', Droplets],
  ['diary', 'Diário experimental', BookOpen],
  ['reports', 'Relatórios', FileText],
  ['settings', 'Configurações', Settings],
  ['diagnosis', 'Diagnóstico do dispositivo', Cpu],
] as const;
const descriptions: Record<Page, string> = {
  overview: 'Acompanhe as duas hortas e deixe os dados contarem a história.',
  monitoring: 'Cada leitura ajuda a entender o comportamento do solo.',
  irrigation: 'Controle local, pulsos curtos e limites de segurança.',
  comparison: 'Os mesmos critérios, para os dois sistemas de irrigação.',
  water: 'Toda água utilizada merece um registro claro.',
  diary: 'O contexto também faz parte do experimento.',
  reports: 'Da observação à evidência científica.',
  settings: 'Preferências, acesso e informações do projeto.',
  diagnosis: 'Verifique a comunicação e explore os cenários do simulador.',
  presentation: '',
};
function getPage(): Page {
  const hash = location.hash.slice(1);
  return hash === 'presentation' || navigation.some(([id]) => id === hash)
    ? (hash as Page)
    : 'overview';
}
function Logo() {
  return (
    <div className="brand">
      <span className="brand-mark">
        <Sprout size={26} />
      </span>
      <span>
        Agro<span>Sense</span>
        <small>Irrigação com evidências</small>
      </span>
    </div>
  );
}

export function App() {
  const [session, setSession] = useState<SessionView | null>(null),
    [loading, setLoading] = useState(true);
  const [connectionError, setConnectionError] = useState('');
  const [theme, setTheme] = useState(() => localStorage.getItem('agrosense-theme') || 'light');
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('agrosense-theme', theme);
  }, [theme]);
  useEffect(() => {
    let active = true;
    void api<SessionView>('/auth/me')
      .then((value) => {
        if (active) {
          setCsrf(value.csrfToken);
          setSession(value);
        }
      })
      .catch((error) => {
        if (active && (!(error instanceof ApiError) || error.status !== 401))
          setConnectionError(
            'Não foi possível verificar a sessão. Aguarde a API iniciar e tente novamente.',
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  const expire = useCallback(() => {
    setSession(null);
    setCsrf('');
  }, []);
  if (loading)
    return (
      <div className="initial-loading">
        <Logo />
        <div className="skeleton" />
        <p>Conectando ao AgroSense…</p>
      </div>
    );
  if (connectionError)
    return (
      <div className="initial-loading">
        <Logo />
        <p role="alert">{connectionError}</p>
        <button className="button primary" onClick={() => location.reload()}>
          Tentar novamente
        </button>
      </div>
    );
  if (!session)
    return (
      <Login
        onLogin={(value) => {
          setCsrf(value.csrfToken);
          setSession(value);
        }}
      />
    );
  return (
    <Workspace
      user={session.user}
      onExpired={expire}
      theme={theme}
      onTheme={() => setTheme((v) => (v === 'light' ? 'dark' : 'light'))}
    />
  );
}
function Login({ onLogin }: { onLogin: (session: SessionView) => void }) {
  const [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function login(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      onLogin(await api<SessionView>('/auth/login', { email, password }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível entrar.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login-page">
      <section className="login-story">
        <Logo />
        <div className="login-story-content">
          <span className="eyebrow">Ciência que começa no solo</span>
          <h1>
            Irrigar com cuidado.
            <br />
            Comparar com evidências.
          </h1>
          <p>
            Duas hortas, dois sistemas de irrigação e uma investigação sobre a relação entre umidade
            e uso da água.
          </p>
          <div className="garden-illustration" aria-hidden="true">
            <div className="soil-line" />
            {[0, 1, 2, 3, 4].map((i) => (
              <div
                className="plant"
                key={i}
                style={{ left: `${8 + i * 19}%`, height: `${65 + (i % 3) * 22}px` }}
              >
                <span />
                <span />
              </div>
            ))}
            <div className="soil-dots" />
          </div>
        </div>
        <span className="login-story-foot">
          <ShieldCheck size={16} />
          Dados reais e simulação em ambientes separados
        </span>
      </section>
      <section className="login-form-section">
        <div className="login-form-wrap">
          <Tag kind="green">
            <Leaf size={13} />
            AgroSense · Fase 1
          </Tag>
          <h2>Bem-vindo ao experimento.</h2>
          <p>Entre para acompanhar as hortas.</p>
          <form onSubmit={(e) => void login(e)}>
            <label>
              E-mail
              <input
                autoComplete="username"
                type="email"
                required
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Seu e-mail"
              />
            </label>
            <label>
              Senha
              <input
                autoComplete="current-password"
                type="password"
                required
                maxLength={256}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Sua senha"
              />
            </label>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button className="button primary" disabled={busy}>
              {busy ? 'Entrando…' : 'Entrar no AgroSense'}
            </button>
          </form>
          <p className="login-help">
            <CircleHelp size={17} />
            No primeiro acesso local, execute <code>npm run setup</code> e consulte{' '}
            <code>.local/acesso-local.txt</code>. Para outros acessos, procure o administrador.
          </p>
        </div>
        <span className="login-copyright">AgroSense · Monitoramento agrícola experimental</span>
      </section>
    </main>
  );
}
function Workspace({
  user,
  onExpired,
  theme,
  onTheme,
}: {
  user: UserView;
  onExpired: () => void;
  theme: string;
  onTheme: () => void;
}) {
  const [page, setPage] = useState<Page>(getPage),
    [mobileOpen, setMobileOpen] = useState(false);
  const [environment, setEnvironment] = useState<Environment>('simulation'),
    [period, setPeriod] = useState<Period>('24');
  const [custom, setCustom] = useState(() => ({
    from: new Date(Date.now() - 27 * 3600000).toISOString().slice(0, 16),
    to: localDateTime(),
  }));
  const [waterOpen, setWaterOpen] = useState(false),
    [pending, setPending] = useState(false);
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const { data, error, realtime, clock, reload } = useData(environment, period, custom, onExpired);
  const presentation = page === 'presentation';
  const canEdit = user.role !== 'visitor' && !presentation;
  const stale =
    !data?.latest ||
    clock - Date.parse(data.latest.measuredAt) > 20000 ||
    !data.device?.lastSeenAt ||
    clock - Date.parse(data.device.lastSeenAt) > 20000;
  useEffect(() => {
    const change = () => {
      setPage(getPage());
      setMobileOpen(false);
    };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 6500);
    return () => clearTimeout(timer);
  }, [toast]);
  const go = (target: Page) => {
    location.hash = target;
    setMobileOpen(false);
  };
  const notice = (text: string, isError = false) => setToast({ text, error: isError });
  async function command(input: CommandInput) {
    if (pending || !canEdit) return;
    setPending(true);
    try {
      await api(`/data/commands?environment=${environment}`, input);
      notice('Solicitação enviada. Aguarde a confirmação do dispositivo.');
      await reload();
    } catch (e) {
      notice(e instanceof Error ? e.message : 'Não foi possível enviar o comando.', true);
    } finally {
      setPending(false);
    }
  }
  async function logout() {
    try {
      await api('/auth/logout', {});
      onExpired();
    } catch {
      notice('Não foi possível encerrar a sessão. Tente novamente.', true);
    }
  }
  const props: PageProps | null = data
    ? { data, stale, canEdit, command, onWater: () => setWaterOpen(true), pending }
    : null;
  return (
    <div className={`app-shell ${presentation ? 'presentation-mode' : ''}`}>
      <a
        className="skip-link"
        href="#main-content"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('main-content')?.focus();
        }}
      >
        Pular para o conteúdo
      </a>
      {!presentation && (
        <>
          {mobileOpen && (
            <button
              className="sidebar-backdrop"
              aria-label="Fechar menu"
              onClick={() => setMobileOpen(false)}
            />
          )}
          <aside className={`sidebar ${mobileOpen ? 'open' : ''}`}>
            <Logo />
            <div className="workspace-name">
              <span className="workspace-avatar">
                <Leaf size={19} />
              </span>
              <div>
                <strong>Projeto de irrigação</strong>
                <small>Experimento comparativo</small>
              </div>
              <ChevronDown size={14} />
            </div>
            <div className="nav-label">EXPERIMENTO</div>
            <nav aria-label="Navegação principal">
              {navigation.map(([id, label, Icon], i) => (
                <a
                  key={id}
                  href={`#${id}`}
                  aria-current={page === id ? 'page' : undefined}
                  className={`${page === id ? 'active' : ''} ${i === 7 ? 'nav-separator' : ''}`}
                  onClick={() => setMobileOpen(false)}
                >
                  <Icon size={19} />
                  <span>{label}</span>
                </a>
              ))}
            </nav>
            <div className="sidebar-bottom">
              <div className="fair-card">
                <span className="fair-icon">
                  <Monitor size={21} />
                </span>
                <h3>A ciência em exposição</h3>
                <p>Uma visão para compartilhar o experimento na feira.</p>
                <button onClick={() => go('presentation')}>
                  Modo apresentação
                  <Maximize2 size={16} />
                </button>
              </div>
              <div className="sidebar-version">
                <span>AgroSense</span>
                <Tag>v0.2 · experimental</Tag>
              </div>
            </div>
          </aside>
        </>
      )}
      <div className="workspace-main">
        <header className="topbar">
          {presentation ? (
            <>
              <Logo />
              <span className="readonly-label">
                <ShieldCheck size={16} />
                Apresentação · somente leitura
              </span>
              <div className="topbar-actions">
                <button
                  className="button"
                  onClick={() =>
                    void document.documentElement
                      .requestFullscreen()
                      .catch(() => notice('Use a opção de tela cheia do navegador.', true))
                  }
                >
                  <Maximize2 size={16} />
                  Tela cheia
                </button>
                <button
                  className="button"
                  onClick={() => {
                    if (document.fullscreenElement) void document.exitFullscreen();
                    go('overview');
                  }}
                >
                  <X size={16} />
                  Sair da apresentação
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="breadcrumb">
                <button
                  className="icon-button menu-button"
                  aria-label="Abrir menu"
                  onClick={() => setMobileOpen((v) => !v)}
                >
                  <Menu size={22} />
                </button>
                <span>Experimento</span>
                <span className="breadcrumb-slash">/</span>
                <strong>{navigation.find(([id]) => id === page)?.[1]}</strong>
              </div>
              <div className="topbar-actions">
                <span className={`connection-pill ${!realtime ? 'muted' : ''}`}>
                  <Radio size={14} />
                  {realtime ? 'Atualização ao vivo' : 'Atualização a cada 5 s'}
                </span>
                <button
                  className="icon-button theme-toggle"
                  onClick={onTheme}
                  aria-label={theme === 'light' ? 'Ativar modo escuro' : 'Ativar modo claro'}
                >
                  {theme === 'light' ? <Moon size={19} /> : <Sun size={19} />}
                </button>
                <span className="user-avatar" title={`${user.name} · ${user.role}`}>
                  {user.name.slice(0, 2).toUpperCase()}
                </span>
                <button
                  className="icon-button"
                  aria-label="Sair da conta"
                  onClick={() => void logout()}
                >
                  <LogOut size={18} />
                </button>
              </div>
            </>
          )}
        </header>
        <main id="main-content" className="main-content" tabIndex={-1}>
          {!presentation && (
            <div className="page-heading">
              <div>
                <div className="page-eyebrow">
                  <span className="tiny-leaf">
                    <Leaf size={13} />
                  </span>
                  Monitoramento agrícola
                </div>
                <h1>{navigation.find(([id]) => id === page)?.[1]}</h1>
                <p>{descriptions[page]}</p>
              </div>
              <div className="heading-actions">
                <button className="button" onClick={() => go('presentation')}>
                  <Monitor size={16} />
                  Apresentar
                </button>
                {canEdit && (
                  <button className="button primary" onClick={() => setWaterOpen(true)}>
                    <Plus size={17} />
                    Registrar água
                  </button>
                )}
              </div>
            </div>
          )}
          <div className={`environment-banner ${environment}`}>
            <div>
              <FlaskConical size={18} />
              <p>
                <strong>
                  {environment === 'simulation' ? 'Ambiente de simulação' : 'Ambiente real'}
                </strong>
                <span>
                  {environment === 'simulation'
                    ? 'Dados sintéticos para demonstração. Não representam resultados do experimento.'
                    : 'Apenas dados de coleta física. Integração com ESP32 ainda não validada.'}
                </span>
              </p>
            </div>
            {!presentation && (
              <label className="environment-picker">
                <span className="sr-only">Ambiente dos dados</span>
                <select
                  value={environment}
                  onChange={(e) => setEnvironment(e.target.value as Environment)}
                >
                  <option value="simulation">Simulação</option>
                  <option value="real">Dados reais</option>
                </select>
                <ChevronDown size={13} />
              </label>
            )}
          </div>
          {!presentation && (
            <div className="filter-bar">
              <div className="device-status" data-stale={stale}>
                {data ? (
                  <DeviceState data={data} stale={stale} />
                ) : (
                  <>
                    <Radio size={15} />
                    Conectando à API
                  </>
                )}
                <span className="filter-separator" />
                <span className="last-update">
                  Última leitura: {dateTime(data?.latest?.measuredAt)}
                </span>
              </div>
              <label className="period-picker">
                <CalendarDays size={15} />
                <span className="sr-only">Período dos dados</span>
                <select value={period} onChange={(e) => setPeriod(e.target.value as Period)}>
                  <option value="1">Última hora</option>
                  <option value="6">Últimas 6 horas</option>
                  <option value="24">Últimas 24 horas</option>
                  <option value="168">Últimos 7 dias</option>
                  <option value="all">Experimento · até 90 dias</option>
                  <option value="custom">Período personalizado</option>
                </select>
                <ChevronDown size={13} />
              </label>
            </div>
          )}
          {!presentation && period === 'custom' && (
            <div className="custom-period">
              <label>
                De (Fortaleza)
                <input
                  type="datetime-local"
                  value={custom.from}
                  onChange={(e) => setCustom({ ...custom, from: e.target.value })}
                />
              </label>
              <label>
                Até (Fortaleza)
                <input
                  type="datetime-local"
                  value={custom.to}
                  onChange={(e) => setCustom({ ...custom, to: e.target.value })}
                />
              </label>
            </div>
          )}
          {error && (
            <div role="alert" className="error-banner">
              <Bell size={18} />
              <span>{error} Os dados anteriores podem estar desatualizados.</span>
              <button className="text-button" onClick={() => void reload()}>
                Tentar novamente
              </button>
            </div>
          )}
          {data?.truncated && (
            <div className="notice">
              <CircleHelp size={18} />
              <p>
                O limite desta consulta foi atingido (5.000 leituras/eventos ou 500 anotações). As
                métricas podem representar apenas parte da janela. Reduza o período ou exporte os
                dados completos.
              </p>
            </div>
          )}
          {Boolean(data?.unplacedCount) && (
            <div className="notice">
              <Bell size={18} />
              <p>
                {data!.unplacedCount} acionamento(s) chegaram sem horário UTC confiável. Foram
                preservados e excluídos das comparações por período; consulte o diagnóstico e
                documente a lacuna.
              </p>
            </div>
          )}
          {data?.latest && stale && (
            <div className="notice">
              <Bell size={18} />
              <p>
                Sem leitura atual confirmada. Última medição válida em{' '}
                {dateTime(data.latest.measuredAt, true)}. O controle local independe da conexão.
              </p>
            </div>
          )}
          {data?.latest?.fault && (
            <div className="error-banner" role="alert">
              <ShieldCheck size={20} />
              <span>
                <strong>Proteção local: {data.latest.fault}.</strong> A bomba deve permanecer
                desligada. Inspecione o sensor e os limites de funcionamento.
              </span>
            </div>
          )}
          {!props ? (
            <div className="loading-grid" aria-busy="true" aria-label="Carregando dados">
              {[0, 1, 2, 3].map((i) => (
                <div className="skeleton" key={i} />
              ))}
              <p>
                {error
                  ? 'A API precisa estar disponível para carregar o experimento.'
                  : 'Carregando o experimento…'}
              </p>
            </div>
          ) : (
            <div className="page-content">
              {page === 'overview' && <Overview {...props} />}
              {page === 'monitoring' && <Monitoring {...props} />}
              {page === 'irrigation' && (
                <>
                  <Irrigation {...props} />
                  <Calibrations {...props} />
                </>
              )}
              {page === 'comparison' && <Comparison {...props} />}
              {page === 'water' && <Water {...props} />}
              {page === 'diagnosis' && <Diagnosis {...props} />}
              {page === 'diary' && <Diary {...props} refresh={reload} />}
              {page === 'reports' && <Reports {...props} />}
              {page === 'presentation' && <Presentation {...props} />}
              {page === 'settings' && (
                <>
                  <ExperimentSettings
                    key={environment}
                    environment={environment}
                    canEdit={canEdit}
                  />
                  <Panel
                    title="Sua conta"
                    extra={
                      <Tag>
                        {user.role === 'admin'
                          ? 'Administrador'
                          : user.role === 'operator'
                            ? 'Operador'
                            : 'Visitante · somente leitura'}
                      </Tag>
                    }
                  >
                    <dl className="definition-list">
                      <div>
                        <dt>Nome</dt>
                        <dd>{user.name}</dd>
                      </div>
                      <div>
                        <dt>E-mail</dt>
                        <dd>{user.email}</dd>
                      </div>
                      <div>
                        <dt>Horários</dt>
                        <dd>America/Fortaleza · UTC−3</dd>
                      </div>
                      <div>
                        <dt>Sessão</dt>
                        <dd>Cookie HttpOnly · validade de 8 horas</dd>
                      </div>
                    </dl>
                  </Panel>
                  <Panel title="Preferências de exibição">
                    <div className="preference-row">
                      <div>
                        <h3>Aparência</h3>
                        <p>Escolha entre os modos claro e escuro.</p>
                      </div>
                      <button className="button" onClick={onTheme}>
                        {theme === 'light' ? <Moon size={17} /> : <Sun size={17} />}Usar modo{' '}
                        {theme === 'light' ? 'escuro' : 'claro'}
                      </button>
                    </div>
                  </Panel>
                  <Panel title="Escopo desta versão">
                    <div className="phase-items">
                      <div>
                        <CheckCircle2 size={18} />
                        Fase 1 · dashboard, API, banco, simulador, consumo manual e apresentação
                        <Tag kind="green">Implementado</Tag>
                      </div>
                      <div>
                        <Cpu size={18} />
                        Firmware e calibração · ensaios físicos pendentes<Tag>Validar hardware</Tag>
                      </div>
                      <div>
                        <BarChart3 size={18} />
                        Diário auditável, CSV e relatório para impressão
                        <Tag kind="green">Disponível</Tag>
                      </div>
                    </div>
                  </Panel>
                </>
              )}
            </div>
          )}
          <footer className="page-footer">
            <span>
              <Sprout size={15} />
              AgroSense · Irrigar quando necessário. Concluir com evidências.
            </span>
            <span>
              {presentation
                ? 'Sem controles de irrigação nesta tela'
                : 'Horários em America/Fortaleza'}
            </span>
          </footer>
        </main>
      </div>
      {toast && (
        <div className={`toast ${toast.error ? 'error' : ''}`} role="status">
          {toast.error ? <CircleHelp size={19} /> : <CheckCircle2 size={19} />}
          <span>{toast.text}</span>
          <button className="icon-button" onClick={() => setToast(null)} aria-label="Fechar aviso">
            <X size={16} />
          </button>
        </div>
      )}
      {waterOpen && canEdit && (
        <WaterDialog
          user={user}
          environment={environment}
          onClose={() => setWaterOpen(false)}
          onSaved={() => {
            setWaterOpen(false);
            notice('Consumo registrado com identificação de origem e ambiente.');
            void reload();
          }}
        />
      )}
    </div>
  );
}
function WaterDialog({
  user,
  environment,
  onClose,
  onSaved,
}: {
  user: UserView;
  environment: Environment;
  onClose: () => void;
  onSaved: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [garden, setGarden] = useState<'A' | 'B'>('B'),
    [volume, setVolume] = useState('');
  const [at, setAt] = useState(localDateTime),
    [responsible, setResponsible] = useState(user.name),
    [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const eventId = useRef(crypto.randomUUID());
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(`/data/water?environment=${environment}`, {
        eventId: eventId.current,
        garden,
        volumeMl: Number(volume),
        occurredAt: new Date(`${at}:00-03:00`).toISOString(),
        responsible,
        notes,
      });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível registrar.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="water-dialog"
      onCancel={(e) => {
        if (busy) e.preventDefault();
        else onClose();
      }}
      aria-labelledby="water-dialog-title"
    >
      <div className="dialog-heading">
        <span className="metric-icon water">
          <Droplets size={22} />
        </span>
        <button
          className="icon-button"
          disabled={busy}
          onClick={onClose}
          aria-label="Fechar registro de água"
        >
          <X size={21} />
        </button>
      </div>
      <h2 id="water-dialog-title">Registrar consumo de água</h2>
      <p>
        Volume informado manualmente ·{' '}
        {environment === 'simulation' ? 'ambiente simulado' : 'ambiente real'}
      </p>
      <form onSubmit={(e) => void save(e)}>
        <div className="form-grid">
          <label>
            Horta
            <select value={garden} onChange={(e) => setGarden(e.target.value as 'A' | 'B')}>
              <option value="B">B · tradicional</option>
              <option value="A">A · automatizada</option>
            </select>
          </label>
          <label>
            Volume (mL)
            <input
              autoFocus
              type="number"
              min="1"
              max="100000"
              step="0.1"
              required
              value={volume}
              onChange={(e) => setVolume(e.target.value)}
              placeholder="Ex.: 250"
            />
          </label>
        </div>
        <label>
          Data e horário (Fortaleza)
          <input
            type="datetime-local"
            required
            value={at}
            onChange={(e) => setAt(e.target.value)}
          />
        </label>
        <label>
          Responsável
          <input
            required
            minLength={2}
            maxLength={100}
            value={responsible}
            onChange={(e) => setResponsible(e.target.value)}
          />
        </label>
        <label>
          Observações
          <textarea
            maxLength={1000}
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Condições da irrigação, recipiente utilizado…"
          />
        </label>
        {garden === 'A' && (
          <div className="notice">
            <CircleHelp size={17} />
            <p>
              Registre apenas uma irrigação adicional. A substituição de uma estimativa por medição
              real ainda não está disponível; não registre o mesmo evento duas vezes.
            </p>
          </div>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <button className="button" type="button" onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button className="button primary" disabled={busy}>
            {busy ? 'Salvando…' : 'Salvar registro'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
