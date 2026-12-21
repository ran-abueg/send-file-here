import { useEffect, useRef, useState } from 'react';
import { CaretLeft, CaretRight } from '@phosphor-icons/react';
import type { PDFDocumentProxy, PDFDocumentLoadingTask, RenderTask } from 'pdfjs-dist';
import { PreviewMessage } from './FilePreview';

export function PdfPreview({ blob }: { blob: Blob }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [rendering, setRendering] = useState(true);
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let cancelled = false;
    let task: PDFDocumentLoadingTask | undefined;
    async function load() {
      const [library, worker, data] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url'), blob.arrayBuffer()]);
      if (cancelled) return;
      library.GlobalWorkerOptions.workerSrc = worker.default;
      task = library.getDocument({ data, cMapUrl: '/pdf-assets/cmaps/', cMapPacked: true, standardFontDataUrl: '/pdf-assets/standard_fonts/', wasmUrl: '/pdf-assets/wasm/' });
      const document = await task.promise;
      if (!cancelled) setPdf(document);
    }
    void load().catch((failure) => { if (!cancelled) setError(failure?.name === 'PasswordException' ? 'This PDF needs a password. Download it to open in your PDF reader.' : 'This PDF may be damaged or unsupported. Download it to open in your PDF reader.'); });
    return () => { cancelled = true; void task?.destroy(); };
  }, [blob]);
  useEffect(() => {
    if (!pdf) return;
    let cancelled = false;
    let task: RenderTask | undefined;
    const host = container.current!;
    setRendering(true);
    void pdf.getPage(page).then(async (documentPage) => {
      if (cancelled) return;
      const original = documentPage.getViewport({ scale: 1 });
      const scale = Math.min(2, 2200 / Math.max(original.width, original.height));
      const viewport = documentPage.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', `PDF page ${page}`);
      task = documentPage.render({ canvas, viewport });
      await task.promise;
      if (!cancelled) { host.replaceChildren(canvas); setRendering(false); }
    }).catch(() => { if (!cancelled) setError('This page could not be displayed. Download the PDF to view it.'); });
    return () => { cancelled = true; task?.cancel(); host.replaceChildren(); };
  }, [pdf, page]);
  if (error) return <PreviewMessage title="Couldn't preview this PDF." detail={error} />;
  return <div className="pdf-preview"><div className="pdf-controls"><button className="icon-button" aria-label="Previous page" disabled={!pdf || page <= 1} onClick={() => setPage((value) => value - 1)}><CaretLeft size={20} /></button><span aria-live="polite">{pdf ? `Page ${page} of ${pdf.numPages}` : 'Loading PDF…'}</span><button className="icon-button" aria-label="Next page" disabled={!pdf || page >= pdf.numPages} onClick={() => setPage((value) => value + 1)}><CaretRight size={20} /></button></div>{rendering && <p className="preview-loading" role="status">Rendering page…</p>}<div className="pdf-canvas" ref={container} aria-busy={rendering} /></div>;
}
