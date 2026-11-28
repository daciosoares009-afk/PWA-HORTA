import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import type { Environment, Snapshot } from '../../shared/src/contracts';
import { api, ApiError } from './api';

export type Period = '1' | '6' | '24' | '168' | 'all' | 'custom';
export function useData(
  environment: Environment,
  period: Period,
  custom: { from: string; to: string },
  onExpired: () => void,
) {
  const [data, setData] = useState<{ scope: string; value: Snapshot } | null>(null);
  const [error, setError] = useState('');
  const [realtime, setRealtime] = useState(false);
  const [clock, setClock] = useState(() => Date.now());
  const busy = useRef(false);
  const scope = `${environment}|${period}|${custom.from}|${custom.to}`;
  const currentScope = useRef(scope);
  useEffect(() => {
    currentScope.current = scope;
  }, [scope]);
  const reload = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const now = new Date();
      const from =
        period === 'custom'
          ? new Date(`${custom.from}:00-03:00`)
          : new Date(now.getTime() - (period === 'all' ? 90 * 24 : Number(period)) * 3600000);
      const to = period === 'custom' ? new Date(`${custom.to}:00-03:00`) : now;
      if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || from >= to)
        throw new Error('Informe um período válido.');
      const query = new URLSearchParams({
        environment,
        from: from.toISOString(),
        to: to.toISOString(),
      });
      const result = await api<Snapshot>(`/data/snapshot?${query}`);
      if (currentScope.current === scope) {
        setData({ scope, value: result });
        setError('');
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) onExpired();
      if (currentScope.current === scope)
        setError(e instanceof Error ? e.message : 'Não foi possível atualizar os dados.');
    } finally {
      busy.current = false;
    }
  }, [environment, period, custom.from, custom.to, scope, onExpired]);
  useEffect(() => {
    let pending = false;
    const initial = setTimeout(() => void reload(), 0);
    const socket = io({ path: '/api/socket.io', withCredentials: true });
    socket.on('connect', () => {
      setRealtime(true);
      socket.emit('subscribe', environment);
      pending = true;
    });
    socket.on('disconnect', () => setRealtime(false));
    socket.on('connect_error', () => setRealtime(false));
    socket.on('data:changed', () => {
      pending = true;
    });
    const timer = setInterval(() => {
      setClock(Date.now());
      if (pending) {
        pending = false;
        void reload();
      }
    }, 1000);
    const poll = setInterval(() => {
      void reload();
    }, 5000);
    return () => {
      socket.disconnect();
      clearTimeout(initial);
      clearInterval(timer);
      clearInterval(poll);
    };
  }, [environment, reload]);
  return { data: data?.scope === scope ? data.value : null, error, realtime, clock, reload };
}
