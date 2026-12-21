import { useEffect, useRef, useState } from 'react';
import { DownloadSimple, Eye, X } from '@phosphor-icons/react';
import { formatBytes, extension } from '../shared/config.mjs';
import { PdfPreview } from './PdfPreview';
import { WordPreview } from './WordPreview';
import './preview.css';

export interface PreviewFile { name: string; size: number; url: string }
const imageTypes: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif' };

export function ViewFileButton({ open, name }: { open: () => void; name: string }) {
  return <button className="text-button preview-button" onClick={open} aria-label={`View ${name}`}><Eye size={19} /><span>View</span></button>;
}

export function FilePreview({ file, close }: { file: PreviewFile; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [error, setError] = useState('');
  const ext = extension(file.name);
  const supported = ext === 'pdf' || ext === 'docx' || ext === 'txt' || !!imageTypes[ext];
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const element = dialog.current!;
    element.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { element.close(); document.body.style.overflow = overflow; previous?.focus(); };
  }, []);
  useEffect(() => {
    if (!supported) return;
    const controller = new AbortController();
    fetch(file.url, { signal: controller.signal, cache: 'no-store' }).then(async (response) => {
      if (!response.ok) throw new Error('File unavailable');
      const data = await response.blob();
      if (!controller.signal.aborted) setBlob(data);
    }).catch(() => { if (!controller.signal.aborted) setError('Could not load this file. Check your connection and try again.'); });
    return () => controller.abort();
  }, [file.url, supported]);
  return <dialog ref={dialog} className="file-preview" aria-labelledby="preview-title" onCancel={close}>
    <header className="preview-header"><div><span className="eyebrow">FILE PREVIEW</span><h2 id="preview-title">{file.name}</h2><span className="preview-size">{formatBytes(file.size)}</span></div><a className="button button-secondary button-small" href={file.url} download={file.name}><DownloadSimple size={18} />Download</a><button className="icon-button" autoFocus aria-label="Close preview" onClick={close}><X size={22} /></button></header>
    <div className="preview-content">
      {!supported ? <PreviewMessage title="Preview isn't available for this format." detail={ext === 'doc' ? 'For older Word (.doc) files, download and open in Word or LibreOffice. Save as .docx or PDF to preview here.' : 'Download this file to open it in a compatible application.'} />
        : error ? <PreviewMessage title="Couldn't preview this file." detail={error} />
        : !blob ? <p className="preview-message" role="status">Opening preview…</p>
        : ext === 'pdf' ? <PdfPreview blob={blob} />
        : ext === 'docx' ? <WordPreview blob={blob} />
        : ext === 'txt' ? <TextPreview blob={blob} />
        : <ImagePreview blob={blob} name={file.name} mime={imageTypes[ext]} />}
    </div>
    <footer className="preview-footer">Previewed on this device. Download the original for printing.{ext === 'docx' && ' Word layout and fonts may differ.'}</footer>
  </dialog>;
}

export function PreviewMessage({ title, detail }: { title: string; detail: string }) {
  return <div className="preview-message" role="status"><Eye size={32} /><h3>{title}</h3><p>{detail}</p></div>;
}

function ImagePreview({ blob, name, mime }: { blob: Blob; name: string; mime: string }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => { const next = URL.createObjectURL(blob.slice(0, blob.size, mime)); setUrl(next); return () => URL.revokeObjectURL(next); }, [blob, mime]);
  return failed ? <PreviewMessage title="This image couldn't be displayed." detail="The image may be damaged or use a format this browser doesn't support. Download it to open in an image app." /> : url ? <div className="image-preview"><img src={url} alt={name} onError={() => setFailed(true)} /></div> : null;
}

function TextPreview({ blob }: { blob: Blob }) {
  const [text, setText] = useState('');
  useEffect(() => { let cancelled = false; void blob.slice(0, 1024 * 1024).text().then((value) => { if (!cancelled) setText(value); }); return () => { cancelled = true; }; }, [blob]);
  return <div className="text-preview">{blob.size > 1024 * 1024 && <p>Showing the first 1 MB. Download to read the full file.</p>}<pre>{text}</pre></div>;
}
