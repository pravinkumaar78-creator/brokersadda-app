import { auth } from './firebase.ts';

let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

async function getActiveFirebaseIdToken(): Promise<string | null> {
  try {
    if (auth.currentUser) {
      return await auth.currentUser.getIdToken();
    }
  } catch {
    // Non-fatal if token refresh fails
  }
  return null;
}

export async function apiRequest<T>(
  url: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'BrokersAddaSPA',
  };
  if (inMemoryAuthToken) {
    headers['X-BrokersAdda-Token'] = inMemoryAuthToken;
  }
  const fbToken = await getActiveFirebaseIdToken();
  if (fbToken) {
    headers['X-Firebase-Id-Token'] = fbToken;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const text = await response.text();
  const contentType = response.headers.get('content-type') || '';
  let data: unknown = null;
  let parsedAsJson = false;
  if (text) {
    try {
      data = JSON.parse(text);
      parsedAsJson = true;
    } catch {
      data = { raw: text };
    }
  } else {
    data = {};
    parsedAsJson = contentType.includes('application/json');
  }

  if (!response.ok) {
    const errPayload = (data && typeof data === 'object' ? data : {}) as {
      error?: string;
      brandAlert?: boolean;
      matches?: string[];
      fields?: string[];
    };
    const err = new Error(errPayload.error || `Request failed (${response.status})`) as Error & {
      status?: number;
      brandAlert?: boolean;
      matches?: string[];
      fields?: string[];
    };
    err.status = response.status;
    err.brandAlert = errPayload.brandAlert;
    err.matches = errPayload.matches;
    err.fields = errPayload.fields;
    throw err;
  }

  if (!parsedAsJson || data === null || typeof data !== 'object') {
    throw new Error('Unexpected server response received. Please refresh the page and try signing in again.');
  }

  return data as T;
}

export async function downloadCsvWithAuth(url: string, filename: string) {
  const headers: Record<string, string> = {};
  if (inMemoryAuthToken) {
    headers['X-BrokersAdda-Token'] = inMemoryAuthToken;
  }
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error('Unable to export CSV.');
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);
}
