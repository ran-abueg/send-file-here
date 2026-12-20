import { useEffect, useState } from 'react';
import { ArrowUpRight, Printer, Question, WifiHigh } from '@phosphor-icons/react';
import { api } from './api';
import { Customer } from './Customer';
import { Shop } from './Shop';
import { Poster } from './Poster';
import type { ShopInfo } from './types';

export function Brand() {
  return <a className="brand" href="/" aria-label="Send file here home"><span className="brand-mark"><Printer size={25} weight="bold" /></span><span>sendfile<span className="brand-dot">.</span></span></a>;
}

export function App() {
  const [info, setInfo] = useState<ShopInfo | null>(null);
  const [connection, setConnection] = useState<'checking' | 'online' | 'offline'>('checking');
  const [help, setHelp] = useState(false);
  const path = window.location.pathname;
  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        const next = await api<ShopInfo>('/api/info');
        if (!cancelled) { setInfo(next); setConnection('online'); }
      } catch { if (!cancelled) setConnection('offline'); }
    };
    void check();
    const timer = setInterval(check, 15_000);
    window.addEventListener('online', check);
    return () => { cancelled = true; clearInterval(timer); window.removeEventListener('online', check); };
  }, []);

  if (path === '/poster') return <Poster />;
  return <>
    <header className="site-header"><div className="header-inner">
      <Brand />
      <span className="header-divider" />
      <span className="shop-name">{info?.shopName || 'The print counter'}</span>
      <div className="header-actions">
        {info?.isShopComputer && <a className="quiet-link dashboard-link" href={path === '/shop' ? '/' : '/shop'}>{path === '/shop' ? 'Customer page' : 'Shop dashboard'}<ArrowUpRight size={16} /></a>}
        <button className="help-button" aria-label="Need help?" onClick={() => setHelp(true)}><Question size={19} /><span>Need help?</span></button>
      </div>
    </div></header>
    {path === '/shop' ? <Shop /> : <Customer info={info} connection={connection} />}
    <footer className="site-footer"><span>Less sending around. More printing.</span><span><WifiHigh size={16} /> Made for the print counter</span></footer>
    {help && <div className="modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget) setHelp(false); }}>
      <HelpDialog close={() => setHelp(false)} wifiName={info?.wifiName || ''} />
    </div>}
  </>;
}

function HelpDialog({ close, wifiName }: { close: () => void; wifiName: string }) {
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    const dialog = document.querySelector<HTMLDialogElement>('#help-dialog');
    dialog?.showModal();
    return () => { dialog?.close(); previous?.focus(); };
  }, []);
  return <dialog id="help-dialog" className="modal" onCancel={close} aria-labelledby="help-title">
    <span className="eyebrow">A LITTLE HELP</span><h2 id="help-title">Let’s get your files here.</h2>
    <ol className="help-steps"><li>Connect to {wifiName ? <strong>{wifiName}</strong> : 'the shop’s Wi-Fi'}.</li><li>Choose files saved on your phone or computer.</li><li>Enter your name, then tap <strong>Send to print counter</strong>.</li><li>Show your reference number to the staff.</li></ol>
    <p>Having trouble? Keep this page open and ask the person at the counter. Sending a file does not start printing or charge you.</p>
    <button className="button button-primary" autoFocus onClick={close}>Got it</button>
  </dialog>;
}
