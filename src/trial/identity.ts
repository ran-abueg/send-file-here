import { get, set } from 'idb-keyval';
import { submissionId } from '../api';

export interface ReceiverIdentity { id: string; privateKey: CryptoKey; publicKey: CryptoKey; publicText: string }
export interface Destination { id: string; publicText: string; name: string }

export function encode(bytes: ArrayBuffer) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function decode(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (character) => character.charCodeAt(0));
}

let identityPromise: Promise<ReceiverIdentity> | undefined;
export function receiverIdentity() {
  identityPromise ??= (async () => {
    if (!crypto.subtle) throw new Error('Open the secure HTTPS website to receive files.');
    const saved = await get<ReceiverIdentity>('sendfile-receiver-v1');
    if (saved?.privateKey && saved.publicKey && saved.id && saved.publicText) return saved;
    const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
    const identity: ReceiverIdentity = {
      id: `sendfile-${submissionId()}`,
      privateKey: keys.privateKey, publicKey: keys.publicKey,
      publicText: encode(await crypto.subtle.exportKey('raw', keys.publicKey)),
    };
    await set('sendfile-receiver-v1', identity);
    return identity;
  })();
  return identityPromise;
}

export function destinationFromHash(hash = window.location.hash): Destination | null {
  try {
    const values = new URLSearchParams(hash.slice(1));
    const id = values.get('receiver') || '';
    const publicText = values.get('key') || '';
    if (!/^sendfile-[0-9a-f-]{36}$/.test(id) || !/^[A-Za-z0-9_-]{87}$/.test(publicText) || decode(publicText).byteLength !== 65) return null;
    return { id, publicText, name: (values.get('name') || 'The print counter').slice(0, 80) };
  } catch { return null; }
}

export function customerLink(identity: ReceiverIdentity, name: string) {
  const values = new URLSearchParams({ receiver: identity.id, key: identity.publicText, name });
  return `${window.location.origin}/#${values}`;
}

const challengeBytes = (id: string, challenge: string) => new TextEncoder().encode(`sendfile-receiver-v1:${id}:${challenge}`);
export async function signChallenge(identity: ReceiverIdentity, challenge: string) {
  return encode(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, identity.privateKey, challengeBytes(identity.id, challenge)));
}
export async function verifyReceiver(destination: Destination, challenge: string, signature: string) {
  try {
    const key = await crypto.subtle.importKey('raw', decode(destination.publicText), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, decode(signature), challengeBytes(destination.id, challenge));
  } catch { return false; }
}
