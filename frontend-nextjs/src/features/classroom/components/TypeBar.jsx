// Type a caption (for anyone who cannot speak or sign right now), with quick phrases in one scrolling row.
import { memo, useState } from 'react';
import { Send } from 'lucide-react';

const QUICK_PHRASES = ['Please repeat that', 'Please slow down', 'I have a question', 'I don’t understand', 'Can you write that on the board?', 'Thank you'];

function TypeBar({ live, onSend }) {
  const [typed, setTyped] = useState('');
  const send = (text) => {
    const t = text.trim();
    if (!t) return;
    onSend(t);
    setTyped('');
  };
  return (
    <div className="typebar">
      <form onSubmit={(e) => { e.preventDefault(); send(typed); }}>
        <label htmlFor="type-caption" className="sr-only">Type a caption</label>
        <input id="type-caption" className="input" value={typed} maxLength={500} disabled={!live} placeholder="Type a caption and press Enter…" onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
        <button className="btn btn-primary btn-square" disabled={!live || !typed.trim()} aria-label="Send caption"><Send size={18} aria-hidden="true" /></button>
      </form>
      <div className="quick-row" role="group" aria-label="Quick phrases">
        {QUICK_PHRASES.map((p) => <button key={p} type="button" className="pill" disabled={!live} onClick={() => send(p)}>{p}</button>)}
      </div>
    </div>
  );
}
export default memo(TypeBar);
