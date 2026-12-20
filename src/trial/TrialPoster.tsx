import { QRCodeSVG } from 'qrcode.react';
import { ArrowLeft, Globe, Printer } from '@phosphor-icons/react';
import { Brand } from '../App';
import { destinationFromHash } from './identity';

export function TrialPoster() {
  const destination = destinationFromHash();
  const address = `${window.location.origin}/${window.location.hash}`;
  return <main className="poster-page"><div className="poster-toolbar"><a className="quiet-link" href="/shop"><ArrowLeft size={18} />Back to receiver</a><button className="button button-primary" disabled={!destination} onClick={() => window.print()}><Printer size={18} />Print sign</button></div><section className="poster-sheet"><Brand /><p className="eyebrow">{destination?.name || 'THE PRINT COUNTER'}</p><h1>Printing?<br /><span>Send your files here.</span></h1><p className="poster-intro">Scan. Choose your files. Meet us at the counter.</p>{destination ? <div className="poster-qr"><QRCodeSVG value={address} size={320} marginSize={4} level="M" title="Scan to send files" /></div> : <p>Open this sign from the shop receiver page.</p>}<p className="poster-address">Can’t scan? Ask the staff to share the customer link.</p><div className="poster-wifi"><Globe size={25} /><span>Use <strong>your own mobile data or Wi-Fi</strong></span></div><p className="poster-bottom">Online trial · No account · No extra app</p></section></main>;
}
