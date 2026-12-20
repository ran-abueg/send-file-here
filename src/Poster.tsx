import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ArrowLeft, Printer, WifiHigh } from '@phosphor-icons/react';
import { api } from './api';
import { Brand } from './App';
import type { Network } from './types';

export function Poster() {
  const [network, setNetwork] = useState<Network | null>(null);
  const [error, setError] = useState('');
  const requested = new URLSearchParams(window.location.search).get('address');
  useEffect(() => { api<Network>('/api/admin/network').then(setNetwork).catch(() => setError('Open this sign from the dashboard on the shop computer.')); }, []);
  const address = network?.addresses.find((item) => item.url === requested)?.url || network?.addresses[0]?.url;
  return <main className="poster-page"><div className="poster-toolbar"><a className="quiet-link" href="/shop"><ArrowLeft size={18} />Back to dashboard</a><button className="button button-primary" disabled={!address} onClick={() => window.print()}><Printer size={18} />Print sign</button></div><section className="poster-sheet"><Brand /><p className="eyebrow">{network?.shopName || 'THE PRINT COUNTER'}</p><h1>Printing?<br /><span>Send your files here.</span></h1><p className="poster-intro">Scan. Choose your files. Meet us at the counter.</p>{address ? <><div className="poster-qr"><QRCodeSVG value={address} size={300} marginSize={4} level="M" title="Scan to send files" /></div><p className="poster-address">Or open <strong>{address}</strong></p></> : <p role="status">{error || (network ? 'Connect to the shop network first.' : 'Preparing your sign…')}</p>}<div className="poster-wifi"><WifiHigh size={25} /><span>First, connect to <strong>{network?.wifiName || 'the shop’s Wi-Fi'}</strong></span></div><p className="poster-bottom">No account. No extra app. Just your files.</p></section></main>;
}
