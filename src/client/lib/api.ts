import type { CommentRequest, InitResponse, OkResponse, SubmitRequest, SubmitResponse } from '../../shared/api';

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

export const api = {
  init: () => fetch('/api/init').then((r) => json<InitResponse>(r)),
  submit: (body: SubmitRequest) =>
    fetch('/api/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => json<SubmitResponse>(r)),
  comment: (body: CommentRequest) =>
    fetch('/api/comment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => json<OkResponse>(r)),
  subscribe: () => fetch('/api/subscribe', { method: 'POST' }).then((r) => json<OkResponse>(r)),
};

export function store<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem('cp:' + key);
    return v === null ? fallback : (JSON.parse(v) as T);
  } catch {
    return fallback;
  }
}

export function save(key: string, v: unknown) {
  try {
    localStorage.setItem('cp:' + key, JSON.stringify(v));
  } catch {
    /* private mode */
  }
}
