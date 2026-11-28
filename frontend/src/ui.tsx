import type { ReactNode } from 'react';
import { Leaf, Droplets, Radio, CircleHelp } from 'lucide-react';
import type { Snapshot } from '../../shared/src/contracts';
import { number } from './format';
export function Panel({
  title,
  description,
  extra,
  children,
  className = '',
}: {
  title: string;
  description?: string;
  extra?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel ${className}`}>
      <div className="panel-heading">
        <div>
          <h2>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        {extra}
      </div>
      {children}
    </section>
  );
}
export function Tag({ children, kind = '' }: { children: ReactNode; kind?: string }) {
  return <span className={`tag ${kind}`}>{children}</span>;
}
export function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="empty">
      <CircleHelp size={28} />
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}
export function GardenMetric({
  garden,
  moisture,
  raw,
  minimum,
  target,
}: {
  garden: 'A' | 'B';
  moisture: number | null;
  raw: number | null;
  minimum: number;
  target: number;
}) {
  const condition =
    moisture === null
      ? 'Sem leitura válida'
      : moisture < minimum
        ? 'Abaixo da faixa configurada'
        : moisture > target
          ? 'Acima da faixa configurada'
          : 'Dentro da faixa configurada';
  return (
    <section className={`metric garden-metric ${garden === 'B' ? 'blue' : ''}`}>
      <div className="metric-top">
        <span className="metric-icon">
          <Leaf size={18} />
        </span>
        <span>Horta {garden}</span>
        <Tag>{garden === 'A' ? 'Automatizada' : 'Tradicional'}</Tag>
      </div>
      <div className="moisture-value">
        <strong>{number(moisture)}</strong>
        <span>{moisture === null ? '' : '%'}</span>
        <svg className="moisture-ring" viewBox="0 0 80 80" aria-hidden="true">
          <circle cx="40" cy="40" r="31" fill="none" stroke="var(--soft)" strokeWidth="7" />
          <circle
            cx="40"
            cy="40"
            r="31"
            fill="none"
            stroke="currentColor"
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={`${(moisture ?? 0) * 1.948} 195`}
            transform="rotate(-90 40 40)"
          />
          <Droplets x="29" y="29" width="22" height="22" />
        </svg>
      </div>
      <p className="metric-label">Índice relativo de umidade</p>
      <div className="metric-foot">
        <span>{condition}</span>
        <small>ADC {number(raw, 0)}</small>
      </div>
    </section>
  );
}
export function DeviceState({ data, stale }: { data: Snapshot; stale: boolean }) {
  return (
    <>
      <Radio size={15} />
      <span>
        {!data.latest
          ? 'Aguardando dispositivo'
          : stale
            ? 'Dados desatualizados'
            : 'Dispositivo comunicando'}
      </span>
    </>
  );
}
export function Table({ headers, children }: { headers: string[]; children: ReactNode }) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
