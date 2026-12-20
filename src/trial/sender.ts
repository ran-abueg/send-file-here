import type { DataConnection, Peer } from 'peerjs';
import { NETWORK_ERROR } from '../api';
import type { Receipt } from '../types';
import { encode, verifyReceiver, type Destination } from './identity';
import { CHUNK_SIZE, COUNTER_OFFLINE, PEER_TIMEOUT, createPeer, message, type Manifest } from './protocol';

export type ConnectionState = 'checking' | 'online' | 'offline';

export class Sender {
  private peer: Peer | null = null;
  private connection: DataConnection | null = null;
  private connecting: Promise<void> | null = null;
  private verified = false;
  private generation = 0;
  private pending: { types: string[]; resolve: (value: Record<string, unknown>) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> } | null = null;

  constructor(private destination: Destination, private onState: (state: ConnectionState) => void) {}

  connect() {
    if (this.verified && this.connection?.open) return Promise.resolve();
    if (this.connecting) return this.connecting;
    this.connecting = this.open().finally(() => { this.connecting = null; });
    return this.connecting;
  }

  private async open() {
    this.close();
    const generation = this.generation;
    this.onState('checking');
    const peer = createPeer();
    this.peer = peer;
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(COUNTER_OFFLINE)), PEER_TIMEOUT);
        peer.once('open', () => { clearTimeout(timer); resolve(); });
        peer.once('error', () => { clearTimeout(timer); reject(new Error(COUNTER_OFFLINE)); });
        peer.once('close', () => { clearTimeout(timer); reject(new Error(COUNTER_OFFLINE)); });
      });
      if (generation !== this.generation) throw new Error(NETWORK_ERROR);
      const connection = peer.connect(this.destination.id, { reliable: true, serialization: 'binary', label: 'sendfile-v1' });
      this.connection = connection;
      const disconnected = () => {
        if (generation !== this.generation) return;
        this.verified = false;
        this.rejectPending(new Error(NETWORK_ERROR));
        this.onState('offline');
      };
      peer.on('error', disconnected);
      connection.on('error', disconnected);
      connection.on('close', disconnected);
      connection.on('data', (raw) => {
        const data = message(raw);
        if (!data || !this.pending) return;
        if (data.type === 'error') {
          this.rejectPending(new Error(typeof data.error === 'string' ? data.error.slice(0, 250) : NETWORK_ERROR));
        } else if (this.pending.types.includes(String(data.type))) {
          const pending = this.pending;
          this.pending = null;
          clearTimeout(pending.timer);
          pending.resolve(data);
        }
      });
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(COUNTER_OFFLINE)), PEER_TIMEOUT);
        connection.once('open', () => { clearTimeout(timer); resolve(); });
        connection.once('error', () => { clearTimeout(timer); reject(new Error(COUNTER_OFFLINE)); });
        connection.once('close', () => { clearTimeout(timer); reject(new Error(COUNTER_OFFLINE)); });
        peer.once('error', () => { clearTimeout(timer); reject(new Error(COUNTER_OFFLINE)); });
      });
      const challenge = encode(crypto.getRandomValues(new Uint8Array(32)).buffer);
      const welcome = await this.exchange({ type: 'hello', challenge }, ['welcome']);
      if (typeof welcome.signature !== 'string' || !await verifyReceiver(this.destination, challenge, welcome.signature)) {
        throw new Error('This receiver does not match your QR code. Ask the staff for the correct link.');
      }
      if (generation !== this.generation) throw new Error(NETWORK_ERROR);
      this.verified = true;
      this.onState('online');
    } catch (error) {
      if (generation === this.generation) this.close();
      throw error;
    }
  }

  private rejectPending(error: Error) {
    if (!this.pending) return;
    const pending = this.pending;
    this.pending = null;
    clearTimeout(pending.timer);
    pending.reject(error);
  }

  private exchange(data: Record<string, unknown>, types: string[]) {
    return new Promise<Record<string, unknown>>((resolve, reject) => {
      if (!this.connection?.open) { reject(new Error(NETWORK_ERROR)); return; }
      this.pending = { types, resolve, reject, timer: setTimeout(() => this.rejectPending(new Error(NETWORK_ERROR)), PEER_TIMEOUT) };
      this.connection.send(data);
    });
  }

  sendFiles = (id: string, form: FormData, onProgress: (progress: number) => void) => {
    const promise = this.transfer(id, form, onProgress).catch((error) => { this.close(); throw error; });
    return { promise, abort: () => this.close() };
  };

  private async transfer(id: string, form: FormData, onProgress: (progress: number) => void): Promise<Receipt> {
    await this.connect();
    const generation = this.generation;
    const files = form.getAll('files') as File[];
    const manifest: Manifest = {
      id, name: String(form.get('name')), notes: String(form.get('notes') || ''),
      copies: Number(form.get('copies')), color: form.get('color') as Manifest['color'], paper: String(form.get('paper')),
      files: files.map((file) => ({ name: file.name, size: file.size })),
    };
    const accepted = await this.exchange({ type: 'offer', manifest }, ['ready', 'receipt']);
    if (accepted.id !== id) throw new Error(NETWORK_ERROR);
    if (accepted.type === 'receipt') return this.receipt(accepted);
    const total = files.reduce((sum, file) => sum + file.size, 0);
    let sent = 0;
    const deadline = Date.now() + 10 * 60 * 1000;
    for (let index = 0; index < files.length; index++) {
      const file = files[index];
      for (let offset = 0; offset < file.size; offset += CHUNK_SIZE) {
        const bytes = await file.slice(offset, offset + CHUNK_SIZE).arrayBuffer();
        while (this.connection?.dataChannel && this.connection.dataChannel.bufferedAmount > 512 * 1024) {
          if (!this.connection.open || generation !== this.generation || Date.now() > deadline) throw new Error(NETWORK_ERROR);
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        if (!this.connection?.open || generation !== this.generation || Date.now() > deadline) throw new Error(NETWORK_ERROR);
        await this.connection.send({ type: 'chunk', index, offset, bytes });
        sent += bytes.byteLength;
        onProgress(Math.min(99, Math.round(sent / total * 100)));
      }
      await this.connection!.send({ type: 'file-end', index });
    }
    const receipt = await this.exchange({ type: 'finish', id }, ['receipt']);
    if (receipt.id !== id) throw new Error(NETWORK_ERROR);
    return this.receipt(receipt);
  }

  private receipt(data: Record<string, unknown>): Receipt {
    if (typeof data.reference !== 'string' || typeof data.receivedAt !== 'string') throw new Error(NETWORK_ERROR);
    return { reference: data.reference, receivedAt: data.receivedAt };
  }

  close() {
    this.generation++;
    this.verified = false;
    this.rejectPending(new Error(NETWORK_ERROR));
    this.connection?.close();
    this.connection = null;
    this.peer?.destroy();
    this.peer = null;
    this.onState('offline');
  }
}
