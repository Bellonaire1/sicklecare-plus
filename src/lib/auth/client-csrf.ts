'use client';

export async function fetchCsrfToken(): Promise<string> {
  try {
    const response = await fetch('/api/auth/csrf');
    if (!response.ok) return '';
    const data: unknown = await response.json();
    if (typeof data !== 'object' || data === null || !('csrfToken' in data)) return '';
    const token = (data as { csrfToken?: unknown }).csrfToken;
    return typeof token === 'string' ? token : '';
  } catch {
    return '';
  }
}

export async function fetchCsrfProtectedPost(path: string, body?: BodyInit): Promise<Response> {
  const csrfToken = await fetchCsrfToken();
  if (!csrfToken) throw new Error('CSRF token unavailable');

  return fetch(path, {
    method: 'POST',
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      'X-CSRF-Token': csrfToken,
    },
    body,
  });
}

export async function logoutWithCsrf(): Promise<void> {
  const response = await fetchCsrfProtectedPost('/api/auth/logout');
  if (response.ok) return;

  let message = 'The server could not complete sign out.';
  try {
    const data: unknown = await response.json();
    if (typeof data === 'object' && data !== null && 'message' in data && typeof data.message === 'string') {
      message = data.message;
    }
  } catch {
    // Keep the safe generic message when the failure response is not JSON.
  }
  throw new Error(message);
}
