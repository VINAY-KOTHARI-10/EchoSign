// CaptionStage - real-time caption display component
import { memo, useEffect, useRef, useState } from 'react';
import { ArrowDown, Pencil } from 'lucide-react';
import { splitHighlights } from '../../../lib/captions';
import { SourceIcon } from '../../../components/GestureIcon';
import { useToast } from '../../../context/ToastContext';

// React.memo: a caption line only re-renders when its own text or the keyword list changes, not on every new caption.
const Highlighted = memo(function Highlighted({ text, keywords }) {
  return splitHighlights(text, keywords).map((p, i) => (p.hit ? <mark key={i} className="kw">{p.text}</mark> : <span key={i}>{p.text}</span>));
});

// Small note under a caption that has no translation yet. The original text is never shown in its place.
const NOTE = { pending: 'Translating…', none: 'Translating…', retrying: 'Translation failed, trying again…', failed: 'Not translated' };
function TranslationNote({ status }) {
  if (!NOTE[status]) return null;
  return <span className="caption-tr-note" data-status={status}>{NOTE[status]}</span>;
}

// The live caption board: keyword highlights, translations, inline corrections, reading-pace queue.
function CaptionStage({
  captions, interim, draft, prefs, theme, fontCss, keywords, translations, translationKey, translationStatus, translating,
  canEdit, onEdit, focusId, waiting, emptyText, draftName,
}) {
  const toast = useToast();
  const boxRef = useRef(null);
  const endRef = useRef(null);
  const [stick, setStick] = useState(true); // follow new captions unless the reader scrolled up
  const [editing, setEditing] = useState(null); // { id, text }
  const [flashId, setFlashId] = useState(null);

  // Follow new captions by scrolling the caption box itself. (scrollIntoView also moved the whole page on every word.)
  useEffect(() => { const el = boxRef.current; if (stick && el) el.scrollTop = el.scrollHeight; }, [captions, interim, draft, stick]);

  const onScroll = () => {
    const el = boxRef.current;
    setStick(el.scrollHeight - el.scrollTop - el.clientHeight < 80);
  };

  // Jump from the transcript search to a caption.
  useEffect(() => {
    if (!focusId) return undefined;
    const el = boxRef.current?.querySelector(`[data-id="${focusId}"]`);
    if (!el) return undefined;
    setStick(false);
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setFlashId(focusId);
    const t = setTimeout(() => setFlashId(null), 2200);
    return () => clearTimeout(t);
  }, [focusId]);

  const save = async () => {
    const { id, text } = editing;
    setEditing(null);
    try { await onEdit(id, text); } catch (err) { toast(err.message, 'error'); }
  };

  const style = {
    background: theme.bg, color: theme.fg, fontSize: prefs.size, fontFamily: fontCss,
    lineHeight: prefs.lineHeight, letterSpacing: `${prefs.letterSpacing}em`,
  };

  return (
    <div className="caption-wrap">
      <div ref={boxRef} className="caption-stage" style={style} onScroll={onScroll} role="log" aria-live="polite" aria-label="Live captions">
        {captions.length === 0 && !interim && !draft && <div style={{ opacity: 0.6, fontSize: 18 }}>{emptyText}</div>}

        {captions.map((c) => {
          const tr = translations?.[translationKey(c)];
          return (
            <div key={c.id} data-id={c.id} className={`caption-line ${flashId === c.id ? 'flash' : ''}`}>
              {prefs.showNames && <span className="caption-who">{c.speakerName}<SourceIcon source={c.source} /></span>}
              {editing?.id === c.id ? (
                <form className="row" onSubmit={(e) => { e.preventDefault(); save(); }}>
                  <input className="input" autoFocus value={editing.text} maxLength={500} style={{ fontSize: 18 }}
                    onChange={(e) => setEditing({ id: c.id, text: e.target.value })} onKeyDown={(e) => e.key === 'Escape' && setEditing(null)} aria-label="Corrected caption" />
                  <button className="btn btn-primary btn-sm" type="submit">Save</button>
                  <button className="btn btn-ghost btn-sm" type="button" style={{ color: 'inherit' }} onClick={() => setEditing(null)}>Cancel</button>
                </form>
              ) : (
                <>
                  <span style={c.partial ? { opacity: 0.85 } : undefined}><Highlighted text={c.text} keywords={keywords} /></span>
                  {c.editedAt && <span className="caption-edited" title={`Original: ${c.originalText}`}>corrected</span>}
                  {canEdit?.(c) && !c.partial && (
                    <button className="caption-edit" onClick={() => setEditing({ id: c.id, text: c.text })} aria-label="Correct this caption"><Pencil size={14} /></button>
                  )}
                </>
              )}
              {tr && editing?.id !== c.id && <span className="caption-tr">{tr}</span>}
              {translating && !tr && editing?.id !== c.id && translationStatus && <TranslationNote status={translationStatus(c)} />}
            </div>
          );
        })}

        {interim && !prefs.paceWpm && (
          <div className="caption-line" style={{ opacity: 0.6 }}>
            {prefs.showNames && <span className="caption-who">{interim.speakerName}<SourceIcon source={interim.source} /></span>}
            {interim.text}…
          </div>
        )}
        {draft && (
          <div className="caption-line" style={{ opacity: 0.6 }}>
            {prefs.showNames && <span className="caption-who">{draftName}</span>}{draft.split(' ').slice(-25).join(' ')}…
          </div>
        )}
        {waiting > 0 && <div className="caption-wait">{waiting} more {waiting === 1 ? 'caption' : 'captions'} waiting at your reading pace</div>}
        <div ref={endRef} />
      </div>
      {!stick && (
        <button className="btn btn-primary btn-sm jump-latest" onClick={() => { setStick(true); }}>
          <ArrowDown size={15} /> Jump to latest
        </button>
      )}
    </div>
  );
}

export default memo(CaptionStage);
