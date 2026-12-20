import type { Receipt } from './types';

export const NETWORK_ERROR = 'Couldn’t send your files. Check your connection and try again.';

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...options, signal: options?.signal || AbortSignal.timeout(8000) });
  const data = response.status === 204 ? null : await response.json();
  if (!response.ok) throw new Error(data?.error || 'Something went wrong. Please try again.');
  return data;
}

// getRandomValues works on local HTTP, where randomUUID may not be available.
export function submissionId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function sendFiles(id: string, data: FormData, onProgress: (progress: number) => void) {
  const xhr = new XMLHttpRequest();
  const promise = new Promise<Receipt>((resolve, reject) => {
    xhr.open('POST', `/api/submissions/${id}`);
    xhr.timeout = 10 * 60 * 1000;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.min(99, Math.round(event.loaded / event.total * 100)));
    };
    xhr.onerror = () => reject(new Error(NETWORK_ERROR));
    xhr.ontimeout = () => reject(new Error(NETWORK_ERROR));
    xhr.onabort = () => reject(new Error('Sending was interrupted. You can try again with the same files.'));
    xhr.onload = () => {
      try {
        const body = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300 && body.reference) resolve(body);
        else reject(new Error(body.error || 'Couldn’t send your files. Please try again.'));
      } catch { reject(new Error(NETWORK_ERROR)); }
    };
    xhr.send(data);
  });
  return { promise, abort: () => xhr.abort() };
}
