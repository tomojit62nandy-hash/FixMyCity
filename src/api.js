import { useEffect, useState } from 'react';

export async function api(path, { body, headers, ...options } = {}) {
  const isJson = body !== undefined && !(body instanceof FormData);
  const response = await fetch('/api' + path, {
    ...options,
    credentials: 'same-origin',
    headers: { ...(isJson && { 'Content-Type': 'application/json' }), ...headers },
    body: isJson ? JSON.stringify(body) : body,
  });
  if (response.status === 204) return undefined;
  if (response.ok) return response.json();
  const data = await response.json().catch(() => ({}));
  const error = new Error(data.message || 'The server could not complete the request.');
  error.status = response.status;
  error.data = data;
  throw error;
}

export function useApi(path, version = 0) {
  const [result, setResult] = useState({ path: null, data: null, error: '' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!path) return undefined;
    const controller = new AbortController();
    api(path, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setResult({ path, data, error: '' });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setResult({ path, data: null, error: error.message });
      });
    return () => controller.abort();
  }, [path, version, attempt]);
  return {
    data: result.path === path ? result.data : null,
    error: result.path === path ? result.error : '',
    loading: Boolean(path && result.path !== path),
    refresh: () => setAttempt((previous) => previous + 1),
    replace: (data) => setResult({ path, data, error: '' }),
  };
}
