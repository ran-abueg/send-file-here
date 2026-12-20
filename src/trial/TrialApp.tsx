import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Globe, Printer } from '@phosphor-icons/react';
import { Brand } from '../App';
import { Customer } from '../Customer';
import { destinationFromHash, type Destination } from './identity';
import { Sender, type ConnectionState } from './sender';
import { TrialShop } from './TrialShop';
import { TrialPoster } from './TrialPoster';
import type { Receipt } from '../types';
import { COUNTER_OFFLINE } from './protocol';
import './trial.css';

export default function TrialApp() {
  const destination = destinationFromHash();
  const path = window.location.pathname;
  if (path === '/poster') return <TrialPoster />;
  return <>
    <header className="site-header"><div className="header-inner"><Brand /><span className="header-divider" /><span className="shop-name">{destination?.name || 'The print counter'}</span><div className="header-actions"><span className="trial-badge">Online trial</span></div></div></header>
    {path === '/shop' ? <TrialShop /> : destination ? <TrialCustomer destination={destination} /> : <TrialWelcome />}
    <footer className="site-footer"><span>Free trial · No cloud file storage</span><span><Globe size={16} />Your data or Wi-Fi. Your choice.</span></footer>
  </>;
}

function TrialWelcome() {
  return <main className="trial-welcome"><div className="success-icon"><Printer size={44} weight="duotone" /></div><span className="eyebrow">TRY THE ONLINE PRINT COUNTER</span><h1>Your counter.<br />Connected.</h1><p>Open the receiver on your shop computer, then scan its QR code from another device to send a test file.</p><a className="button button-primary" href="/shop">Open shop receiver<ArrowRight size={18} /></a><div className="trial-welcome-note"><strong>Sending a file?</strong><p>Use the QR code or the full link shared by the shop. It connects you to the correct receiver.</p></div><p className="trial-fine-print">This trial uses direct browser connections. Some networks may not connect without a relay. Use sample files while testing.</p></main>;
}

function TrialCustomer({ destination }: { destination: Destination }) {
  const sender = useRef<Sender | null>(null);
  const [connection, setConnection] = useState<ConnectionState>('checking');
  const [error, setError] = useState('');
  useEffect(() => {
    const instance = new Sender(destination, setConnection);
    sender.current = instance;
    let cancelled = false;
    instance.connect().catch((failure) => { if (!cancelled) setError(failure instanceof Error ? failure.message : COUNTER_OFFLINE); });
    return () => { cancelled = true; instance.close(); sender.current = null; };
  }, [destination.id, destination.publicText]);
  const send = (id: string, data: FormData, progress: (value: number) => void) => {
    setError('');
    return sender.current?.sendFiles(id, data, progress) || { promise: Promise.reject<Receipt>(new Error(COUNTER_OFFLINE)), abort() {} };
  };
  return <>
    {error && <div className="trial-connection-note" role="status">{error} Your files stay on your device until you send them.</div>}
    <Customer info={{ shopName: destination.name, wifiName: '', retentionHours: 0, isShopComputer: false }} connection={connection} transferMode="trial" send={send} />
  </>;
}
