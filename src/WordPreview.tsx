import { useEffect, useRef, useState } from 'react';
import { PreviewMessage } from './FilePreview';

// Isolate document styles, disable scripts/forms, and block external document resources.
const frameDocument = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; font-src data: blob:; base-uri 'none'; form-action 'none'"><style>body{margin:0;background:#eef0eb}.docx-wrapper{padding:20px!important;background:#eef0eb!important}section.docx{max-width:100%;box-sizing:border-box}img{max-width:100%}@media(max-width:600px){section.docx{padding:24px!important}}</style></head><body></body></html>`;

export function WordPreview({ blob }: { blob: Blob }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    const document = frame.current!.contentDocument!;
    const body = document.createElement('div');
    const styles = document.createElement('div');
    document.body.replaceChildren(styles, body);
    async function render() {
      const { renderAsync } = await import('docx-preview');
      if (cancelled) return;
      await renderAsync(blob, body, styles, { useBase64URL: true, renderAltChunks: false });
      // A preview does not need active links or embedded frames.
      body.querySelectorAll('a').forEach((link) => link.removeAttribute('href'));
      body.querySelectorAll('iframe, object, embed, script, form').forEach((element) => element.remove());
      if (!cancelled) setLoaded(true);
    }
    void render().catch(() => { if (!cancelled) setError(true); });
    return () => { cancelled = true; body.remove(); styles.remove(); };
  }, [blob, ready]);
  if (error) return <PreviewMessage title="Couldn't preview this Word document." detail="The file may be damaged or password protected. Download it to open in Word or LibreOffice." />;
  return <div className="word-preview">{!loaded && <p className="preview-loading" role="status">Rendering Word document…</p>}<iframe ref={frame} title="Word document preview" sandbox="allow-same-origin" srcDoc={frameDocument} onLoad={() => setReady(true)} style={{ visibility: loaded ? 'visible' : 'hidden' }} /></div>;
}
