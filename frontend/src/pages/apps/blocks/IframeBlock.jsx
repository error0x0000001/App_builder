import { BlockFrame } from './BlockFrame.jsx';

/** Another page inside this one, sandboxed. The server only accepts http(s) addresses. */
export default function IframeBlock({ block, onSettings }) {
  const { url, html, mode, allowFullscreen } = block.settings;
  const h = block.heightPx ? { height: block.heightPx - 80 } : undefined;
  return (
    <BlockFrame block={block} onSettings={onSettings}>
      {mode === 'html' ? (html ? <iframe title={block.title || 'Embedded HTML'} srcDoc={html} sandbox="" className="h-96 w-full rounded-lg bg-white" style={h} /> : <p className="text-sm text-muted">Write some HTML in the settings.</p>)
        : url ? <iframe title={block.title || 'Embedded page'} src={url} sandbox="allow-scripts allow-same-origin allow-forms allow-popups" referrerPolicy="no-referrer" allowFullScreen={allowFullscreen} className="h-96 w-full rounded-lg bg-white" style={h} />
        : <p className="text-sm text-muted">Enter a web address in the settings.</p>}
    </BlockFrame>
  );
}
