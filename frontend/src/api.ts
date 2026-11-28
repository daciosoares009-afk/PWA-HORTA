export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
let csrfToken = '';
export function setCsrf(token: string) {
  csrfToken = token;
}
export async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, {
    credentials: 'include',
    cache: 'no-store',
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(body === undefined ? {} : { 'X-CSRF-Token': csrfToken }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15000),
  });
  const result = await response.json().catch(() => ({ message: 'Resposta inválida do servidor.' }));
  if (!response.ok)
    throw new ApiError(result.message || 'Não foi possível concluir a operação.', response.status);
  return result as T;
}
