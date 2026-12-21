import { FilePreview, ViewFileButton, type PreviewFile } from './FilePreview';
import { useCallback, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ArrowSquareOut, Check, CheckCircle, Clock, DownloadSimple, Files, Tray as Inbox, Printer, QrCode, Trash, WarningCircle, WifiHigh } from '@phosphor-icons/react';
import { api } from './api';
import { FileIcon } from './Customer';
import { formatBytes } from '../shared/config.mjs';
import type { Job, Network } from './types';

interface JobResponse { jobs: Job[]; usedBytes: number; maxStorageBytes: number }

export function Shop() {
  const [data, setData] = useState<JobResponse | null>(null);
  const [network, setNetwork] = useState<Network | null>(null);
  const [address, setAddress] = useState('');
  const [filter, setFilter] = useState<'received' | 'completed' | 'all'>('received');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [deleteJob, setDeleteJob] = useState<Job | null>(null);
  const [preview, setPreview] = useState<(PreviewFile & { jobId: string }) | null>(null);
  const [copied, setCopied] = useState(false);
  const [search, setSearch] = useState('');
  const refresh = useCallback(async () => {
    const jobs = await api<JobResponse>('/api/admin/jobs');
    setData(jobs);
  }, []);
  useEffect(() => {
    let cancelled = false;
    async function poll() {
      try { const next = await api<JobResponse>('/api/admin/jobs'); if (!cancelled) { setData(next); setError(''); } }
      catch (failure) { if (!cancelled) setError(failure instanceof Error ? failure.message : 'Check your connection and try again.'); }
    }
    void poll();
    api<Network>('/api/admin/network').then((next) => {
      if (cancelled) return;
      setNetwork(next);
      const saved = localStorage.getItem('sendfile-network');
      setAddress(next.addresses.find((item) => item.url === saved)?.url || next.addresses[0]?.url || '');
    }).catch(() => {});
    const timer = setInterval(poll, 4000);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);

  async function changeStatus(job: Job) {
    setBusy(job.id);
    try {
      await api(`/api/admin/jobs/${job.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: job.status === 'received' ? 'completed' : 'received' }) });
      await refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not update the submission.'); }
    finally { setBusy(''); }
  }

  async function removeJob(job: Job) {
    setBusy(job.id);
    try { await api(`/api/admin/jobs/${job.id}`, { method: 'DELETE' }); setDeleteJob(null); await refresh(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not delete the files.'); }
    finally { setBusy(''); }
  }

  const pending = data?.jobs.filter((job) => job.status === 'received').length || 0;
  const visible = data?.jobs.filter((job) => (filter === 'all' || job.status === filter) && `${job.reference} ${job.name}`.toLowerCase().includes(search.toLowerCase())) || [];

  return <main className="shop-layout">
    <div className="shop-heading"><div><span className="eyebrow">YOUR SHOP WORKSPACE</span><h1>At the counter<span>.</span></h1><p>Every file, in one place. Ready when you are.</p></div><div className="connection-badge"><span className="status-dot" />{error ? 'Connection needs attention' : data ? 'Inbox is live' : 'Connecting…'}</div></div>
    <div className="shop-grid"><section className="inbox-section">
      <div className="inbox-stats"><div><Inbox size={21} /><strong>{pending}</strong><span>waiting to print</span></div><div><CheckCircle size={21} /><strong>{(data?.jobs.length || 0) - pending}</strong><span>completed</span></div></div>
      <div className="inbox-toolbar"><div className="inbox-tabs" aria-label="Filter submissions">{(['received', 'completed', 'all'] as const).map((tab) => <button key={tab} className={filter === tab ? 'active' : ''} aria-pressed={filter === tab} onClick={() => setFilter(tab)}>{tab === 'received' ? 'New arrivals' : tab === 'completed' ? 'Completed' : 'All files'}{tab === 'received' && <span>{pending}</span>}</button>)}</div><input aria-label="Find name or reference" placeholder="Find name or reference" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      {error && <div className="error-message" role="alert"><WarningCircle size={20} /><span>{error}</span></div>}
      {!data && !error ? <div className="inbox-empty" role="status"><div className="loading-line" /><p>Opening your inbox…</p></div> : !visible.length ? <div className="inbox-empty"><div className="empty-icon"><Files size={37} weight="duotone" /></div><h2>{search ? 'No matching files' : filter === 'completed' ? 'Nothing completed yet' : 'Ready for the first file.'}</h2><p>{search ? 'Try another name or reference number.' : filter === 'completed' ? 'Finished print jobs will appear here.' : 'Have a customer scan your QR code. Their files will appear here automatically.'}</p></div> : <div className="job-list">{visible.map((job) => <article className="job-card" key={job.id}>
        <div className="job-heading"><div><span className="job-reference">#{job.reference}</span><h2>{job.name}</h2></div><span className={`job-status ${job.status}`}>{job.status === 'received' ? <Clock size={14} /> : <CheckCircle size={14} />}{job.status === 'received' ? 'Received' : 'Completed'}</span></div>
        <div className="job-meta"><span>{new Date(job.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span><span>{job.color === 'color' ? 'Color' : 'Black & white'}</span><span>{job.paper}</span><span>{job.copies} {job.copies === 1 ? 'copy' : 'copies'}</span></div>
        {job.notes && <p className="job-note">{job.notes}</p>}
        <div className="job-files">{job.files.map((file) => <div className="file-row" key={file.id}><span className="file-type-icon"><FileIcon name={file.name} /></span><div><strong>{file.name}</strong><span>{formatBytes(file.size)}</span></div><ViewFileButton name={file.name} open={() => setPreview({ name: file.name, size: file.size, url: `/api/admin/jobs/${job.id}/files/${file.id}`, jobId: job.id })} /><a className="icon-button download-button" href={`/api/admin/jobs/${job.id}/files/${file.id}`} download={file.name} aria-label={`Download ${file.name}`}><DownloadSimple size={20} /></a></div>)}</div>
        <div className="job-actions"><button className="text-button delete-button" disabled={busy === job.id} onClick={() => setDeleteJob(job)}><Trash size={16} />Delete files</button><button className="button button-secondary button-small" disabled={busy === job.id} onClick={() => changeStatus(job)}>{job.status === 'received' ? <Check size={16} /> : <Inbox size={16} />}{job.status === 'received' ? 'Mark completed' : 'Move to new arrivals'}</button></div>
      </article>)}</div>}
    </section>
    <aside className="shop-sidebar"><section className="qr-card"><div className="sidebar-title"><QrCode size={20} /><h2>Your counter QR</h2></div><p>One scan. Straight to your inbox.</p>
      {address ? <><div className="qr-frame"><QRCodeSVG value={address} size={190} marginSize={4} level="M" title="Customer upload page" /></div><label className="small-label" htmlFor="network-address">Shop network address</label><select id="network-address" value={address} onChange={(event) => { setAddress(event.target.value); localStorage.setItem('sendfile-network', event.target.value); }}>{network?.addresses.map((item) => <option key={item.address} value={item.url}>{item.name} · {item.address}</option>)}</select><p className="address-text">{address}</p><div className="qr-actions"><a className="button button-primary" href={`/poster?address=${encodeURIComponent(address)}`} target="_blank" rel="noreferrer"><Printer size={18} />Print QR sign</a><button className="button button-secondary" onClick={async () => { try { await navigator.clipboard.writeText(address); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setError('Copy the address shown below the QR code.'); } }}>{copied ? <><Check size={16} />Copied</> : 'Copy link'}</button></div></> : <div className="network-empty"><WifiHigh size={30} /><p>Connect this computer to your shop network to create a customer QR code.</p></div>}
      <div className="sidebar-notice"><WifiHigh size={18} /><span>Customers need your shop’s Wi-Fi. Choose the address for that network above.</span></div>
    </section>
    <section className="storage-note"><ShieldNotice /><p>Files stay on this computer and leave the inbox after {network?.retentionHours || 24} hours. Downloaded copies stay until you delete them.</p>{data && <span>{formatBytes(data.usedBytes)} of {formatBytes(data.maxStorageBytes)} inbox space used</span>}</section>
    <a className="quiet-link customer-preview" href="/" target="_blank" rel="noreferrer">Open customer page<ArrowSquareOut size={17} /></a>
    </aside></div>
    {deleteJob && <DeleteDialog job={deleteJob} busy={busy === deleteJob.id} close={() => setDeleteJob(null)} remove={() => void removeJob(deleteJob)} />}
    {preview && data?.jobs.some((job) => job.id === preview.jobId) && <FilePreview key={preview.url} file={preview} close={() => setPreview(null)} />}
  </main>;
}

function ShieldNotice() { return <div className="sidebar-title"><Files size={18} /><h2>A temporary inbox</h2></div>; }

export function DeleteDialog({ job, busy, close, remove }: { job: Job; busy: boolean; close: () => void; remove: () => void }) {
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    const dialog = document.querySelector<HTMLDialogElement>('#delete-dialog');
    dialog?.showModal();
    return () => { dialog?.close(); previous?.focus(); };
  }, []);
  return <dialog className="modal" id="delete-dialog" aria-labelledby="delete-title" onCancel={(event) => { if (busy) event.preventDefault(); else close(); }}><span className="eyebrow">CLEAR INBOX SPACE</span><h2 id="delete-title">Delete these files?</h2><p>This removes {job.name}’s submission <strong>#{job.reference}</strong> and its {job.files.length} {job.files.length === 1 ? 'file' : 'files'} from the inbox. Downloaded copies are unaffected.</p><div className="modal-actions"><button className="button button-secondary" autoFocus disabled={busy} onClick={close}>Keep files</button><button className="button button-danger" disabled={busy} onClick={remove}>{busy ? 'Deleting…' : 'Delete files'}</button></div></dialog>;
}
