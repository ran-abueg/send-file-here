import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Check, CheckCircle, File, FileArrowUp, FilePdf, Image, LockSimple, Minus, Plus, Printer, ShieldCheck, WarningCircle, WifiHigh, X } from '@phosphor-icons/react';
import { EXTENSIONS, LIMITS, extension, formatBytes } from '../shared/config.mjs';
import { sendFiles, submissionId } from './api';
import type { Receipt, ShopInfo } from './types';

export function FileIcon({ name, size = 24 }: { name: string; size?: number }) {
  const ext = extension(name);
  if (ext === 'pdf') return <FilePdf size={size} weight="duotone" />;
  if (['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'].includes(ext)) return <Image size={size} weight="duotone" />;
  return <File size={size} weight="duotone" />;
}

export function Customer({ info, connection, transferMode = 'local', send = sendFiles }: { info: ShopInfo | null; connection: 'checking' | 'online' | 'offline'; transferMode?: 'local' | 'trial'; send?: typeof sendFiles }) {
  const [files, setFiles] = useState<File[]>([]);
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [copies, setCopies] = useState(1);
  const [color, setColor] = useState('black-white');
  const [paper, setPaper] = useState('A4');
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const errorBox = useRef<HTMLDivElement>(null);
  const successBox = useRef<HTMLDivElement>(null);
  const id = useRef(submissionId());
  const sending = useRef(false);
  const abort = useRef<(() => void) | null>(null);
  const dragDepth = useRef(0);

  useEffect(() => { if (error) errorBox.current?.focus(); }, [error]);
  useEffect(() => { if (receipt) successBox.current?.focus(); }, [receipt]);
  useEffect(() => () => abort.current?.(), []);
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [busy]);

  function changed() { id.current = submissionId(); setError(''); }
  function addFiles(incoming: FileList | File[]) {
    if (sending.current) return;
    const combined = [...files];
    for (const file of Array.from(incoming)) {
      if (!EXTENSIONS.includes(extension(file.name))) { setError(`“${file.name}” is not supported. Try a PDF, document, or photo.`); return; }
      if (!file.size) { setError(`“${file.name}” is empty. Choose another file.`); return; }
      if (file.size > LIMITS.maxFileBytes) { setError(`“${file.name}” is too large. Each file must be 25 MB or smaller.`); return; }
      if (!combined.some((existing) => existing.name === file.name && existing.size === file.size && existing.lastModified === file.lastModified)) combined.push(file);
    }
    if (combined.length > LIMITS.maxFiles) { setError('You can send up to 10 files at a time.'); return; }
    if (combined.reduce((sum, file) => sum + file.size, 0) > LIMITS.maxTotalBytes) { setError('Keep your files under 100 MB in total.'); return; }
    changed(); setFiles(combined);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    if (!files.length) { setError('Choose at least one file to send.'); return; }
    if (!name.trim()) { setError('Enter your name so the staff can find your files.'); return; }
    sending.current = true;
    setBusy(true); setError(''); setProgress(0);
    const data = new FormData();
    data.append('name', name.trim()); data.append('notes', notes); data.append('copies', String(copies)); data.append('color', color); data.append('paper', paper);
    files.forEach((file) => data.append('files', file));
    const request = send(id.current, data, setProgress);
    abort.current = request.abort;
    try { setReceipt(await request.promise); setProgress(100); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Couldn’t send your files. Please try again.'); }
    finally { setBusy(false); sending.current = false; abort.current = null; }
  }

  function reset() {
    setReceipt(null); setFiles([]); setNotes(''); setProgress(0); setCopies(1); setColor('black-white'); setPaper('A4'); changed();
  }

  return <main className="customer-layout">
    <section className="intro">
      <div className={`connection-badge ${connection}`} role="status"><span className="status-dot" />{connection === 'online' ? 'Connected to the counter' : connection === 'checking' ? 'Connecting to the counter' : 'Check your connection'}</div>
      <h1>Your files.<br />{' '}At the <span>counter.</span></h1>
      <p className="intro-description">Ready to print? Send your documents and photos straight to us. We’ll take it from here.</p>
      <ol className="journey">
        <li><span className="step-number">1</span><div><strong>Choose your files</strong><p>Documents, photos, and everything to print.</p></div></li>
        <li><span className="step-number">2</span><div><strong>Make it yours</strong><p>Add your name and printing preferences.</p></div></li>
        <li><span className="step-number">3</span><div><strong>Meet us at the counter</strong><p>Show your reference. We’ll handle the rest.</p></div></li>
      </ol>
      <div className="wifi-note"><WifiHigh size={22} /><div><strong>{transferMode === 'trial' ? 'Use your own data or Wi-Fi' : info?.wifiName ? `Connect to ${info.wifiName}` : 'Use the shop’s Wi-Fi'}</strong><p>Keep this page open until your files arrive.</p></div></div>
      <div className="intro-footnote"><Check size={15} weight="bold" /> No account needed <span /> No extra app</div>
    </section>

    <section className="send-panel" aria-label="Send files to the print counter">
      {receipt ? <div className="success-content" ref={successBox} tabIndex={-1}>
        <div className="success-icon"><CheckCircle size={56} weight="duotone" /></div>
        <span className="eyebrow">SAFE AT THE COUNTER</span>
        <h2>Your files are here.</h2>
        <p>Thanks, {name.trim()}. Show this reference to the staff to get your printing started.</p>
        <div className="receipt"><span>YOUR PRINT REFERENCE</span><strong>{receipt.reference}</strong><div><span>{files.length} {files.length === 1 ? 'file' : 'files'} received</span><CheckCircle size={18} weight="fill" /></div></div>
        <p className="success-note">We’ll confirm your print settings and price with you before printing.</p>
        <button className="button button-primary" onClick={reset}>Send more files<Plus size={18} /></button>
        <span className="privacy-note"><ShieldCheck size={16} /> Only the shop can access your files</span>
      </div> : <form onSubmit={submit}>
        <div className="panel-heading"><div><span className="eyebrow">LET’S GET IT PRINTED</span><h2>Send your files</h2></div><span className="panel-heading-icon"><Printer size={24} /></span></div>
        <fieldset disabled={busy} className="upload-fields">
          <legend className="sr-only">Files and printing instructions</legend>
          <input ref={input} className="sr-only" type="file" tabIndex={-1} multiple accept={EXTENSIONS.map((ext) => `.${ext}`).join(',')} aria-label="Choose files" onChange={(event) => { if (event.target.files) addFiles(event.target.files); event.target.value = ''; }} />
          <div className={`drop-zone ${dragging ? 'is-dragging' : ''} ${files.length ? 'has-files' : ''}`} onDragEnter={(event) => { event.preventDefault(); dragDepth.current++; setDragging(true); }} onDragOver={(event) => event.preventDefault()} onDragLeave={(event) => { event.preventDefault(); if (--dragDepth.current <= 0) { dragDepth.current = 0; setDragging(false); } }} onDrop={(event) => { event.preventDefault(); dragDepth.current = 0; setDragging(false); addFiles(event.dataTransfer.files); }}>
            <div className="upload-symbol"><FileArrowUp size={34} weight="duotone" /></div>
            <strong>{dragging ? 'Drop your files here' : files.length ? 'A few more to print?' : 'A little drop. A big first step.'}</strong>
            <p>Drag files here, or choose from your device</p>
            <button type="button" className="button button-secondary choose-button" onClick={() => input.current?.click()}><Plus size={17} weight="bold" />{files.length ? 'Add more files' : 'Choose files'}</button>
            <span className="file-hint">PDF, documents & photos · Up to 25 MB each</span>
          </div>
          {files.length > 0 && <div className="selected-files" aria-label="Selected files">
            <div className="selected-heading"><span>{files.length} of 10 files</span><span>{formatBytes(files.reduce((sum, file) => sum + file.size, 0))} total</span></div>
            {files.map((file, index) => <div className="file-row" key={`${file.name}-${file.lastModified}`}><span className="file-type-icon"><FileIcon name={file.name} /></span><div><strong>{file.name}</strong><span>{formatBytes(file.size)}</span></div><button type="button" className="icon-button" aria-label={`Remove ${file.name}`} onClick={() => { changed(); setFiles(files.filter((_, i) => i !== index)); }}><X size={18} /></button></div>)}
          </div>}
          <div className="form-divider" />
          <div className="field"><label htmlFor="customer-name">Your name <span className="required">*</span></label><input id="customer-name" name="name" placeholder="So we know whose files these are" required maxLength={80} autoComplete="given-name" value={name} onChange={(event) => { changed(); setName(event.target.value); }} /></div>
          <div className="preferences-heading"><span>Printing preferences</span><span>Confirm with us at the counter</span></div>
          <div className="print-options">
            <div className="field"><label id="color-label">Print color</label><div className="segmented-control" role="group" aria-labelledby="color-label"><button type="button" aria-pressed={color === 'black-white'} className={color === 'black-white' ? 'selected' : ''} onClick={() => { changed(); setColor('black-white'); }}><span className="ink-dot mono" />Black & white</button><button type="button" aria-pressed={color === 'color'} className={color === 'color' ? 'selected' : ''} onClick={() => { changed(); setColor('color'); }}><span className="ink-dot color" />Color</button></div></div>
            <div className="field"><label htmlFor="paper-size">Paper size</label><select id="paper-size" value={paper} onChange={(event) => { changed(); setPaper(event.target.value); }}><option>A4</option><option>Letter</option><option>Legal</option><option>A3</option></select></div>
            <div className="field"><label htmlFor="copies">Copies</label><div className="stepper"><button type="button" aria-label="Fewer copies" disabled={copies <= 1 || busy} onClick={() => { changed(); setCopies(copies - 1); }}><Minus size={14} /></button><input id="copies" type="number" min="1" max="99" value={copies} onChange={(event) => { changed(); setCopies(Math.min(99, Math.max(1, Number(event.target.value) || 1))); }} /><button type="button" aria-label="More copies" disabled={copies >= 99 || busy} onClick={() => { changed(); setCopies(copies + 1); }}><Plus size={14} /></button></div></div>
          </div>
          <div className="field notes-field"><label htmlFor="instructions">Anything else? <span className="optional">Optional</span></label><textarea id="instructions" rows={2} maxLength={1000} placeholder="e.g. Print pages 1–3 only, double-sided" value={notes} onChange={(event) => { changed(); setNotes(event.target.value); }} /></div>
        </fieldset>
        {error && <div className="error-message" ref={errorBox} tabIndex={-1} role="alert"><WarningCircle size={21} /><div><strong>{error}</strong><span>Your selected files are still here.</span></div></div>}
        <div className="send-footer">
          {busy && <div className="upload-progress" role="status"><div><span>{progress >= 99 ? 'Confirming your files arrived…' : 'Sending your files…'}</span><span>{progress}%</span></div><progress value={progress} max={100} aria-label="Upload progress" /><span>Keep this page open. Your files are on their way.</span></div>}
          <button className="button button-primary send-button" type="submit" disabled={busy}>{busy ? 'Sending to the counter…' : error ? 'Try again' : 'Send to print counter'}{!busy && <ArrowRight size={19} />}</button>
          <p className="privacy-note"><LockSimple size={15} />Only the shop can access your files.</p>
          <p className="retention-note">{transferMode === 'trial' ? 'Transferred to the shop’s browser. No cloud file storage.' : `Automatically removed from the inbox after ${info?.retentionHours || 24} hours.`}</p>
        </div>
      </form>}
    </section>
  </main>;
}
