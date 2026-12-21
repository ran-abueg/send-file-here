import { Peer, type PeerOptions } from 'peerjs';
import { EXTENSIONS, LIMITS, extension } from '../../shared/config.mjs';

export const INBOX_LIMIT = 256 * 1024 * 1024;
// Stay below PeerJS's 16,300-byte packet limit including the message envelope.
export const CHUNK_SIZE = 12 * 1024;
export const PEER_TIMEOUT = 25_000;
export const COUNTER_OFFLINE = 'Couldn’t connect to the counter. Check your connection and ask the staff to keep the receiver page open, then try again.';

export function createPeer(id?: string) {
  // Public free signaling only. No TURN credentials or file relay are configured.
  const options: PeerOptions = {
    debug: 0,
    config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] },
  };
  if (import.meta.env.VITE_PEER_HOST) {
    options.host = import.meta.env.VITE_PEER_HOST;
    options.port = Number(import.meta.env.VITE_PEER_PORT || 443);
    options.path = '/';
    options.secure = import.meta.env.VITE_PEER_SECURE !== 'false';
  }
  return id ? new Peer(id, options) : new Peer(options);
}

export interface Manifest {
  id: string; name: string; notes: string; copies: number; color: 'color' | 'black-white'; paper: string;
  files: { name: string; size: number }[];
}

export function validManifest(value: unknown): value is Manifest {
  if (!value || typeof value !== 'object') return false;
  const v = value as Manifest;
  return typeof v.id === 'string' && /^[0-9a-f-]{36}$/.test(v.id)
    && typeof v.name === 'string' && !!v.name.trim() && v.name.length <= LIMITS.maxNameLength
    && typeof v.notes === 'string' && v.notes.length <= LIMITS.maxNotesLength
    && Number.isInteger(v.copies) && v.copies >= 1 && v.copies <= 99
    && ['color', 'black-white'].includes(v.color) && ['A4', 'Letter', 'Legal', 'A3'].includes(v.paper)
    && Array.isArray(v.files) && v.files.length >= 1 && v.files.length <= LIMITS.maxFiles
    && v.files.every((f) => f && typeof f.name === 'string' && f.name.length <= 200
      && EXTENSIONS.includes(extension(f.name)) && Number.isInteger(f.size) && f.size > 0 && f.size <= LIMITS.maxFileBytes)
    && v.files.reduce((sum, file) => sum + file.size, 0) <= LIMITS.maxTotalBytes;
}

export function message(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const result = value as Record<string, unknown>;
  return typeof result.type === 'string' ? result : null;
}
