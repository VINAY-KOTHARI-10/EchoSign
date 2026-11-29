import { memo, useEffect, useRef, useState } from 'react';
import { BookOpen, Camera, CameraOff, Delete, Eraser, Plus, RotateCcw, Send, Space, Trash2 } from 'lucide-react';
import { GESTURES } from '../../../lib/signGestures';
import { GestureIcon } from '../../../components/GestureIcon';
import { confidenceLabel } from '../../../lib/recognition';
import { LETTERS } from '../../../lib/fingerspelling';
import HandDiagram from '../../signs/components/HandDiagram';
import { StatusBadge } from '../../../components/ui';
import { useToast } from '../../../context/ToastContext';

const SAMPLES = 8;

// What the camera is doing right now, in words (shown on screen and announced to screen readers).
export function signStatus(sign, paused) {
  if (paused) return { status: 'warn', text: 'Paused' };
  if (sign.status === 'error') return { status: 'error', text: 'Camera unavailable' };
  if (sign.status === 'loading') return { status: 'info', text: 'Starting…' };
  if (sign.status === 'running') {
    const c = sign.current;
    if (c && c.unsure) return { status: 'warn', text: `Unsure: ${c.unsure.join(' or ')}` };
    if (c) return { status: 'ok', text: `Detected: ${c.letter || c.phrase}` };
    return sign.hand === 'detected' ? { status: 'info', text: 'Hand seen, hold a letter' } : { status: 'info', text: 'Show your hand' };
  }
  return { status: 'off', text: 'Off' };
}

// Camera card in the right rail: the live preview (the video and canvas are rendered once, because the recogniser attaches
// to them), what was detected, the mode switch, and (for fingerspelling) the word being built.
function SignCameraCard({ sign, signMode, setSignMode, word, setWord, autoSend, setAutoSend, sendWord, live, paused, onOpenGuide }) {
  const running = sign.status === 'running' || sign.status === 'loading';
  const st = signStatus(sign, paused);
  const c = sign.current;
  const showVideo = running;

  return (
    <section className="card rail-card sign-card" aria-labelledby="sign-h">
      <div className="row between">
        <h2 id="sign-h" className="rail-title"><Camera size={18} aria-hidden="true" /> Sign to text</h2>
        <span aria-live="polite"><StatusBadge status={st.status}>{st.text}</StatusBadge></span>
      </div>

      <div className="seg" role="group" aria-label="Sign recognition mode">
        <button type="button" className={signMode === 'letters' ? 'on' : ''} aria-pressed={signMode === 'letters'} onClick={() => setSignMode('letters')}>Fingerspell A–Z</button>
        <button type="button" className={signMode === 'phrases' ? 'on' : ''} aria-pressed={signMode === 'phrases'} onClick={() => setSignMode('phrases')}>Phrase gestures</button>
      </div>

      <div className="sign-view">
        <video ref={sign.videoRef} playsInline muted aria-label="Your camera preview (mirrored)" hidden={!showVideo} />
        <canvas ref={sign.canvasRef} aria-hidden="true" hidden={!showVideo} />
        {!showVideo && (
          <div className={`sign-empty ${sign.status === 'error' ? 'error' : ''}`} role={sign.status === 'error' ? 'alert' : undefined}>
            {sign.status === 'error' ? <CameraOff size={26} aria-hidden="true" /> : <Camera size={26} aria-hidden="true" />}
            <b>{sign.status === 'error' ? 'Camera unavailable' : 'Camera is off'}</b>
            <span>{sign.status === 'error' ? (sign.error || 'Allow camera access using the icon in your browser’s address bar, then try again.') : 'Your video stays on this device. Only the recognised text is shared.'}</span>
          </div>
        )}
        {showVideo && (
          <div className={`detect ${c ? '' : 'idle'}`} aria-hidden="true">
            <i />
            <span>
              {sign.status === 'loading' ? 'Loading hand tracking…' : c && c.unsure ? <>Not sure: <b>{c.unsure.join(' / ')}</b></> : c ? <>{c.letter ? 'Reading' : 'Sign detected'}: <b>{c.letter || c.phrase}</b></> : sign.hand === 'detected' ? 'Hand seen' : 'Show your hand'}
              {c && <span className="bar"><i style={{ width: `${sign.progress * 100}%` }} /></span>}
            </span>
          </div>
        )}
      </div>

      <button type="button" className={`btn btn-block ${running ? 'btn-outline' : 'btn-primary'}`} disabled={!live} onClick={running ? sign.stop : sign.start}>
        {running ? <><CameraOff size={18} aria-hidden="true" /> Stop camera</> : <><Camera size={18} aria-hidden="true" /> {sign.status === 'error' ? 'Try again' : 'Start camera'}</>}
      </button>

      {signMode === 'letters' && (
        <div className="spell">
          <div className="field-label" id="spell-label">Word being spelled</div>
          <div className="spell-box" role="status" aria-labelledby="spell-label" aria-live="polite">
            {word ? <span className="mono">{word}</span> : <span className="muted" style={{ fontSize: 14, fontWeight: 500, letterSpacing: 0 }}>Letters you sign appear here</span>}
          </div>
          <div className="spell-actions">
            <button type="button" className="tool" onClick={() => setWord((w) => `${w} `)} disabled={!word}><Space size={16} aria-hidden="true" /> Space</button>
            <button type="button" className="tool" onClick={() => setWord((w) => w.slice(0, -1))} disabled={!word}><Delete size={16} aria-hidden="true" /> Delete</button>
            <button type="button" className="tool" onClick={() => { setWord((w) => w.slice(0, -1)); sign.reject(); }} disabled={!word} title="Remove the last letter and sign it again"><RotateCcw size={16} aria-hidden="true" /> Retry</button>
            <button type="button" className="tool" onClick={() => setWord('')} disabled={!word}><Eraser size={16} aria-hidden="true" /> Clear</button>
          </div>
          <button type="button" className="btn btn-primary btn-block" onClick={sendWord} disabled={!live || !word.trim()}><Send size={16} aria-hidden="true" /> Accept &amp; send</button>
          <label className="check"><input type="checkbox" checked={autoSend} onChange={(e) => setAutoSend(e.target.checked)} /> Send automatically after a pause</label>
        </div>
      )}

      <button type="button" className="rail-link guide-link" onClick={onOpenGuide}><BookOpen size={15} aria-hidden="true" /> {signMode === 'letters' ? 'ASL alphabet guide' : 'Supported gestures'}</button>
    </section>
  );
}
export const SignCamera = memo(SignCameraCard);

// Reference card: which letters / gestures are supported, plus the teacher's recorder for class gestures.
export function SignGuide({ sign, signMode, setSignMode, customGestures, canManage, onSaveGestures }) {
  const toast = useToast();
  const [teaching, setTeaching] = useState(false);
  const [phrase, setPhrase] = useState('');
  const [step, setStep] = useState(''); // '', 'countdown:3', 'capturing', 'saving'
  const timers = useRef([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const record = () => {
    const name = phrase.trim();
    if (!name) return toast('Type the phrase this gesture should caption', 'error');
    if (sign.status !== 'running') return toast('Start the camera first', 'error');
    if (signMode !== 'phrases') setSignMode('phrases');
    const samples = [];
    const later = (fn, ms) => timers.current.push(setTimeout(fn, ms));
    [3, 2, 1].forEach((n, i) => later(() => setStep(`countdown:${n}`), i * 1000));
    later(() => {
      setStep('capturing');
      for (let i = 0; i < SAMPLES; i++) later(() => { const v = sign.vectorRef.current; if (v) samples.push(v); }, i * 220);
      later(async () => {
        if (samples.length < 5) { setStep(''); return toast('Keep your hand in view while recording — try again', 'error'); }
        setStep('saving');
        try {
          await onSaveGestures([...customGestures, { id: crypto.randomUUID(), name, phrase: name, samples }]);
          toast(`Saved gesture for “${name}”`, 'success');
          setPhrase(''); setTeaching(false);
        } catch (err) { toast(err.message, 'error'); }
        setStep('');
      }, SAMPLES * 220 + 150);
    }, 3000);
  };

  const remove = async (id) => {
    try { await onSaveGestures(customGestures.filter((g) => g.id !== id)); } catch (err) { toast(err.message, 'error'); }
  };

  return (
    <section className="card" aria-labelledby="guide-h">
      <h2 id="guide-h" className="card-title">{signMode === 'letters' ? 'ASL alphabet guide' : 'Supported gestures'}</h2>
      <p className="notice"><b>Supported:</b> ASL letters A–Z (J and Z need a motion) and the phrase gestures below. <b>Not supported:</b> full sentences or other sign languages.</p>

      {signMode === 'letters' ? (
        <>
          <p className="muted" style={{ fontSize: 13, margin: '10px 0' }}>Hold the hand upright, palm toward the camera, in good light. Diagrams are simplified.</p>
          <div className="letter-grid">
            {Object.entries(LETTERS).map(([ch, info]) => (
              <div key={ch} className="letter-cell">
                <HandDiagram letter={ch} size={56} label={false} />
                <div><b>{ch}</b>
                  {info.motion ? <span className="badge badge-warn">Needs motion</span> : info.shaky ? <span className="badge badge-warn">Less reliable</span> : <span className="badge badge-ok">Reliable</span>}
                  <span className="muted">{info.hint}</span></div>
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="stack" style={{ gap: 8, marginTop: 12 }}>
            {GESTURES.map((g) => (
              <div key={g.id} className="row" style={{ fontSize: 14 }}>
                <span style={{ width: 30, color: 'var(--violet)', display: 'inline-flex' }}><GestureIcon id={g.id} /></span>
                <span className="muted" style={{ width: 100 }}>{g.label}</span>
                <b>“{g.phrase}”</b>
              </div>
            ))}
            {customGestures.map((g) => (
              <div key={g.id} className="row" style={{ fontSize: 14 }}>
                <span style={{ width: 30, color: 'var(--violet)', display: 'inline-flex' }}><GestureIcon id="Open_Palm" /></span>
                <span className="badge badge-info" style={{ width: 100, justifyContent: 'center' }}>Class sign</span>
                <b style={{ flex: 1 }}>“{g.phrase}”</b>
                {canManage && <button className="btn btn-ghost btn-sm btn-icon" onClick={() => remove(g.id)} aria-label={`Delete the class gesture for ${g.phrase}`}><Trash2 size={15} aria-hidden="true" /></button>}
              </div>
            ))}
          </div>

          {canManage && (
            <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
              {!teaching ? (
                <button className="btn btn-outline btn-sm" onClick={() => setTeaching(true)}><Plus size={15} aria-hidden="true" /> Teach the class a new gesture</button>
              ) : (
                <div className="stack" style={{ gap: 10 }}>
                  <p className="muted" style={{ fontSize: 13 }}>Type the word or phrase, start the camera, then click Record and hold the hand shape still for 2 seconds. Use shapes that look clearly different from each other.</p>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label htmlFor="gesture-phrase">Phrase for the new gesture</label>
                    <input id="gesture-phrase" className="input" placeholder="e.g. Equation" value={phrase} maxLength={120} onChange={(e) => setPhrase(e.target.value)} />
                  </div>
                  {step && <p role="status" className="chip chip-amber" style={{ alignSelf: 'flex-start' }}>{step.startsWith('countdown') ? `Get ready… ${step.split(':')[1]}` : step === 'capturing' ? 'Recording — hold the gesture' : 'Saving…'}</p>}
                  <div className="row">
                    <button className="btn btn-primary btn-sm" disabled={!!step} onClick={record}>{step ? 'Recording…' : 'Record gesture'}</button>
                    <button className="btn btn-ghost btn-sm" disabled={!!step} onClick={() => { setTeaching(false); setPhrase(''); }}>Cancel</button>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
