import { FilePreview, ViewFileButton, type PreviewFile } from '../FilePreview';
import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ArrowSquareOut, Check, CheckCircle, Clock, DownloadSimple, Files, Globe, Printer, QrCode, Tray, Trash, WarningCircle } from '@phosphor-icons/react';
import { FileIcon } from '../Customer';
import { DeleteDialog } from '../Shop';
import { formatBytes } from '../../shared/config.mjs';
import { customerLink, receiverIdentity, type ReceiverIdentity } from './identity';
import { Receiver, type ReceiverState, type TrialJob } from './receiver';
import { INBOX_LIMIT } from './protocol';

export function TrialShop() {
  const receiver = useRef<Receiver | null>(null);
  const [identity, setIdentity] = useState<ReceiverIdentity | null>(null);
  const [jobs, setJobs] = useState<TrialJob[]>([]);
  const [state, setState] = useState<ReceiverState>('connecting');
  const [error, setError] = useState('');
  const [name, setName] = useState(() => localStorage.getItem('sendfile-shop-name') || 'The print counter');
  const [filter, setFilter] = useState<'received' | 'completed' | 'all'>('received');
  const [search, setSearch] = useState('');
  const [deleting, setDeleting] = useState<TrialJob | null>(null);
  const [preview, setPreview] = useState<(PreviewFile & { jobId: string }) | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let cancelled = false;
    receiverIdentity().then((value) => {
      if (cancelled) return;
      setIdentity(value);
      receiver.current = new Receiver(value, setJobs, (next, message) => { setState(next); setError(message || ''); });
    }).catch(() => { if (!cancelled) { setState('offline'); setError('This browser could not create a receiver. Allow site storage and use the HTTPS website.'); } });
    return () => { cancelled = true; receiver.current?.stop(); receiver.current = null; };
  }, []);
  useEffect(() => {
    if (!jobs.length) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [jobs.length]);

  const link = identity ? customerLink(identity, name.trim() || 'The print counter') : '';
  const pending = jobs.filter((job) => job.status === 'received').length;
  const visible = jobs.filter((job) => (filter === 'all' || job.status === filter) && `${job.reference} ${job.name}`.toLowerCase().includes(search.toLowerCase()));
  const used = jobs.reduce((sum, job) => sum + job.files.reduce((n, file) => n + file.size, 0), 0);
  return <main className="shop-layout">
    <div className="shop-heading"><div><span className="eyebrow">YOUR ONLINE TRIAL</span><h1>At the counter<span>.</span></h1><p>Keep this tab open to receive files from another device.</p></div><div className={`connection-badge ${state === 'offline' ? 'offline' : state === 'connecting' ? 'checking' : ''}`} role="status"><span className="status-dot" />{state === 'ready' ? 'Ready to receive' : state === 'connecting' ? 'Connecting receiver…' : 'Receiver is offline'}</div></div>
    <div className="trial-memory-note"><WarningCircle size={22} /><div><strong>Download files before closing this tab.</strong><p>This trial keeps received files in browser memory. Refreshing or closing this page clears the inbox. Your QR identity stays in this browser.</p></div></div>
    {['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname) && <div className="trial-memory-note"><Globe size={22} /><div><strong>You’re viewing a local preview.</strong><p>Use “Open customer page” to try sending from another tab on this computer. Publish the trial before scanning its QR with a phone.</p></div></div>}
    {error && <div className="error-message" role="alert"><WarningCircle size={20} /><span>{error}</span></div>}
    <div className="shop-grid"><section className="inbox-section">
      <div className="inbox-stats"><div><Tray size={21} /><strong>{pending}</strong><span>waiting to print</span></div><div><CheckCircle size={21} /><strong>{jobs.length - pending}</strong><span>completed</span></div></div>
      <div className="inbox-toolbar"><div className="inbox-tabs" aria-label="Filter submissions">{(['received', 'completed', 'all'] as const).map((tab) => <button key={tab} className={filter === tab ? 'active' : ''} aria-pressed={filter === tab} onClick={() => setFilter(tab)}>{tab === 'received' ? 'New arrivals' : tab === 'completed' ? 'Completed' : 'All files'}{tab === 'received' && <span>{pending}</span>}</button>)}</div><input aria-label="Find name or reference" placeholder="Find name or reference" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      {!visible.length ? <div className="inbox-empty"><div className="empty-icon"><Files size={37} weight="duotone" /></div><h2>{search ? 'No matching files' : filter === 'completed' ? 'Nothing completed yet' : 'Ready for the first file.'}</h2><p>{search ? 'Try another name or reference.' : 'Scan this receiver’s QR on another device. Try sending a sample file using mobile data.'}</p></div> : <div className="job-list">{visible.map((job) => <article className="job-card" key={job.id}>
        <div className="job-heading"><div><span className="job-reference">#{job.reference}</span><h2>{job.name}</h2></div><span className={`job-status ${job.status}`}>{job.status === 'received' ? <Clock size={14} /> : <CheckCircle size={14} />}{job.status === 'received' ? 'Received' : 'Completed'}</span></div>
        <div className="job-meta"><span>{new Date(job.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span><span>{job.color === 'color' ? 'Color' : 'Black & white'}</span><span>{job.paper}</span><span>{job.copies} {job.copies === 1 ? 'copy' : 'copies'}</span></div>
        {job.notes && <p className="job-note">{job.notes}</p>}
        <div className="job-files">{job.files.map((file) => <div className="file-row" key={file.id}><span className="file-type-icon"><FileIcon name={file.name} /></span><div><strong>{file.name}</strong><span>{formatBytes(file.size)}</span></div><ViewFileButton name={file.name} open={() => setPreview({ name: file.name, size: file.size, url: file.url, jobId: job.id })} /><a className="icon-button download-button" href={file.url} download={file.name} aria-label={`Download ${file.name}`}><DownloadSimple size={20} /></a></div>)}</div>
        <div className="job-actions"><button className="text-button delete-button" onClick={() => setDeleting(job)}><Trash size={16} />Delete files</button><button className="button button-secondary button-small" onClick={() => receiver.current?.complete(job.id)}><Check size={16} />{job.status === 'received' ? 'Mark completed' : 'Move to new arrivals'}</button></div>
      </article>)}</div>}
    </section><aside className="shop-sidebar"><section className="qr-card"><div className="sidebar-title"><QrCode size={20} /><h2>Your receiver QR</h2></div><p>Works with mobile data or another Wi-Fi network.</p>
      <div className="field trial-shop-name"><label htmlFor="trial-shop-name">Shop name</label><input id="trial-shop-name" value={name} maxLength={80} onChange={(event) => { setName(event.target.value); localStorage.setItem('sendfile-shop-name', event.target.value); }} /></div>
      {link && <><div className="qr-frame"><QRCodeSVG value={link} size={220} marginSize={4} level="M" title="Customer upload page" /></div><label className="small-label" htmlFor="customer-link">Full customer link</label><input id="customer-link" aria-label="Full customer link" className="trial-link-input" value={link} readOnly onFocus={(event) => event.target.select()} /><div className="qr-actions"><a className="button button-primary" href={`/poster${new URL(link).hash}`} target="_blank" rel="noreferrer"><Printer size={18} />Print QR sign</a><button className="button button-secondary" onClick={async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setError('Select and copy the full customer link shown above.'); } }}>{copied ? <><Check size={16} />Copied</> : 'Copy customer link'}</button></div></>}
      <div className="sidebar-notice"><Globe size={18} /><span>Keep one receiver tab open. Some networks need a relay, which this free trial does not include.</span></div>
    </section><section className="storage-note"><div className="sidebar-title"><Files size={18} /><h2>Files stay in this tab</h2></div><p>No cloud file storage. Downloaded copies stay on your computer until you delete them.</p><span>{formatBytes(used)} of {formatBytes(INBOX_LIMIT)} inbox memory used</span></section>{link && <a className="quiet-link customer-preview" href={link} target="_blank" rel="noreferrer">Open customer page<ArrowSquareOut size={17} /></a>}</aside></div>
    {deleting && <DeleteDialog job={deleting} busy={false} close={() => setDeleting(null)} remove={() => { receiver.current?.delete(deleting.id); setDeleting(null); }} />}
    {preview && jobs.some((job) => job.id === preview.jobId) && <FilePreview key={preview.url} file={preview} close={() => setPreview(null)} />}
  </main>;
}
