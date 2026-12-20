import type { DataConnection, Peer } from 'peerjs';
import { submissionId } from '../api';
import type { Job, Receipt } from '../types';
import { signChallenge, type ReceiverIdentity } from './identity';
import { CHUNK_SIZE, INBOX_LIMIT, createPeer, message, validManifest, type Manifest } from './protocol';

export interface TrialJob extends Job { files: (Job['files'][number] & { url: string })[] }
export type ReceiverState = 'connecting' | 'ready' | 'offline';

export class Receiver {
  private peer: Peer;
  private jobs = new Map<string, TrialJob>();
  private receipts = new Map<string, Receipt>();
  private connections = new Set<DataConnection>();
  private activeIds = new Set<string>();
  private reserved = 0;
  private stopped = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(identity: ReceiverIdentity, private onJobs: (jobs: TrialJob[]) => void, private onState: (state: ReceiverState, error?: string) => void) {
    this.onState('connecting');
    this.peer = createPeer(identity.id);
    this.peer.on('open', () => this.onState('ready'));
    this.peer.on('connection', (connection) => this.accept(connection, identity));
    this.peer.on('disconnected', () => {
      this.onState('offline', 'Connection lost. Reconnecting to the receiving service…');
      this.reconnectTimer = setTimeout(() => { if (!this.stopped && !this.peer.destroyed) this.peer.reconnect(); }, 2000);
    });
    this.peer.on('error', (error) => {
      if (error.type === 'peer-unavailable') return;
      this.onState('offline', error.type === 'unavailable-id'
        ? 'This receiver is already open in another tab. Close that tab, then try again.'
        : 'Couldn’t connect the receiver. Check your internet connection and try again.');
    });
  }

  private accept(connection: DataConnection, identity: ReceiverIdentity) {
    if (this.connections.size >= 8 || connection.label !== 'sendfile-v1') { connection.close(); return; }
    this.connections.add(connection);
    let authenticated = false;
    let manifest: Manifest | null = null;
    let chunks: ArrayBuffer[] = [];
    let blobs: Blob[] = [];
    let fileIndex = 0;
    let offset = 0;
    let reservation = 0;
    let cleaned = false;
    let timer: ReturnType<typeof setTimeout>;
    const release = () => {
      if (manifest) this.activeIds.delete(manifest.id);
      this.reserved -= reservation;
      reservation = 0; manifest = null; chunks = []; blobs = []; fileIndex = 0; offset = 0;
    };
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      clearTimeout(timer); release(); this.connections.delete(connection);
    };
    const fail = (error: string) => {
      if (connection.open) connection.send({ type: 'error', error });
      cleanup();
      setTimeout(() => connection.close(), 100);
    };
    const touch = () => { clearTimeout(timer); timer = setTimeout(() => { connection.close(); cleanup(); }, 120_000); };
    touch();
    connection.on('close', cleanup);
    connection.on('error', cleanup);
    connection.on('data', async (raw) => {
      if (cleaned) return;
      touch();
      const data = message(raw);
      if (!data) { fail('The transfer could not be read. Please try again.'); return; }
      try {
        if (data.type === 'hello' && !authenticated) {
          if (typeof data.challenge !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(data.challenge)) throw new Error('Invalid connection request.');
          // Proves that this receiver owns the identity embedded in the printed QR.
          const signature = await signChallenge(identity, data.challenge);
          if (cleaned || !connection.open) return;
          authenticated = true;
          connection.send({ type: 'welcome', signature });
          return;
        }
        if (!authenticated) throw new Error('Connect to the counter before sending files.');
        if (data.type === 'offer') {
          if (manifest || !validManifest(data.manifest)) throw new Error('Check your files and print details, then try again.');
          const offered = data.manifest;
          const receipt = this.receipts.get(offered.id);
          if (receipt) { connection.send({ type: 'receipt', id: offered.id, ...receipt }); return; }
          if (this.activeIds.has(offered.id)) throw new Error('Your files are still arriving. Wait a moment and try again.');
          const size = offered.files.reduce((sum, file) => sum + file.size, 0);
          if (this.activeIds.size >= 4 || this.usedBytes() + this.reserved + size > INBOX_LIMIT) throw new Error('The counter is busy or its inbox is full. Please ask the staff for help.');
          manifest = offered; reservation = size; this.reserved += size; this.activeIds.add(offered.id);
          connection.send({ type: 'ready', id: manifest.id });
          return;
        }
        if (!manifest) throw new Error('Start a new transfer before sending file data.');
        if (data.type === 'chunk') {
          if (data.index !== fileIndex || data.offset !== offset || !(data.bytes instanceof ArrayBuffer)
            || data.bytes.byteLength === 0 || data.bytes.byteLength > CHUNK_SIZE
            || !manifest.files[fileIndex] || offset + data.bytes.byteLength > manifest.files[fileIndex].size) throw new Error('A file arrived incomplete. Please try again.');
          chunks.push(data.bytes); offset += data.bytes.byteLength;
        } else if (data.type === 'file-end') {
          if (data.index !== fileIndex || !manifest.files[fileIndex] || offset !== manifest.files[fileIndex].size) throw new Error('A file arrived incomplete. Please try again.');
          blobs.push(new Blob(chunks, { type: 'application/octet-stream' }));
          chunks = []; offset = 0; fileIndex++;
        } else if (data.type === 'finish') {
          if (data.id !== manifest.id || fileIndex !== manifest.files.length || chunks.length) throw new Error('Some files did not arrive. Please try again.');
          const createdAt = new Date().toISOString();
          let reference: string;
          do { reference = submissionId().slice(0, 6).toUpperCase(); }
          while ([...this.jobs.values()].some((job) => job.reference === reference));
          const job: TrialJob = {
            ...manifest, name: manifest.name.trim(), reference, createdAt, status: 'received',
            files: manifest.files.map((file, index) => ({
              id: submissionId(), name: file.name.split(/[\\/]/).pop()!.replace(/[\x00-\x1f\x7f]/g, ''),
              size: file.size, url: URL.createObjectURL(blobs[index]),
            })),
          };
          this.jobs.set(job.id, job);
          const receipt = { reference, receivedAt: createdAt };
          this.receipts.set(job.id, receipt);
          if (this.receipts.size > 500) this.receipts.delete(this.receipts.keys().next().value!);
          release();
          this.publish();
          connection.send({ type: 'receipt', id: job.id, ...receipt });
        } else throw new Error('The transfer could not be read. Please try again.');
      } catch (error) { fail(error instanceof Error ? error.message : 'Couldn’t receive your files. Please try again.'); }
    });
  }

  private publish() { this.onJobs([...this.jobs.values()].reverse()); }
  usedBytes() { return [...this.jobs.values()].reduce((sum, job) => sum + job.files.reduce((n, file) => n + file.size, 0), 0); }
  complete(id: string) {
    const job = this.jobs.get(id);
    if (job) { job.status = job.status === 'received' ? 'completed' : 'received'; this.publish(); }
  }
  delete(id: string) {
    const job = this.jobs.get(id);
    job?.files.forEach((file) => URL.revokeObjectURL(file.url));
    this.jobs.delete(id); this.publish();
  }
  reconnect() { if (this.peer.disconnected && !this.peer.destroyed) this.peer.reconnect(); }
  stop() {
    this.stopped = true;
    clearTimeout(this.reconnectTimer);
    for (const connection of this.connections) connection.close();
    this.peer.destroy();
    for (const job of this.jobs.values()) job.files.forEach((file) => URL.revokeObjectURL(file.url));
    this.jobs.clear();
  }
}
