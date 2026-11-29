// EchoSign Bot: a help chat in the bottom-right corner of every signed-in page. Answers come from the AI on the server.
import { useEffect, useRef, useState } from 'react';
import { RotateCcw, Send, X } from 'lucide-react';
import * as api from '@/services';
import { LogoMark } from './Logo';

const STORE = 'echosign-bot';
const HELLO = { role: 'bot', text: 'Hi, I am EchoSign Bot. Ask me how to use EchoSign, or for help with a language.' };
const IDEAS = ['How do I join a class?', 'How does Sign Lab work?', 'Tips to improve my pronunciation'];

const load = () => { try { const v = JSON.parse(sessionStorage.getItem(STORE) || 'null'); return Array.isArray(v) && v.length ? v : [HELLO]; } catch { return [HELLO]; } };

export default function EchoBot() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState(load);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef(null);
  const input = useRef(null);

  useEffect(() => { try { sessionStorage.setItem(STORE, JSON.stringify(messages.slice(-30))); } catch { /* private mode */ } }, [messages]);
  useEffect(() => { if (open) { end.current?.scrollIntoView({ block: 'end' }); input.current?.focus(); } }, [open, messages, busy]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const send = async (raw) => {
    const message = (raw ?? text).trim();
    if (!message || busy) return;
    const history = messages.filter((m) => m !== HELLO);
    setMessages((m) => [...m, { role: 'user', text: message }]);
    setText(''); setBusy(true);
    try {
      const r = await api.bot.chat({ message, history });
      setMessages((m) => [...m, { role: 'bot', text: r.data.reply }]);
    } catch (err) {
      setMessages((m) => [...m, { role: 'bot', text: err.message || 'Sorry, I could not answer that right now.', error: true }]);
    } finally { setBusy(false); }
  };

  return (
    <div className="echobot">
      {open && (
        <section className="echobot-panel" role="dialog" aria-label="EchoSign Bot">
          <header className="echobot-head">
            <LogoMark size={32} />
            <div><b>EchoSign Bot</b><small>AI help for EchoSign and languages</small></div>
            <button type="button" className="btn btn-ghost btn-icon" onClick={() => { setMessages([HELLO]); }} aria-label="Start a new chat" title="New chat"><RotateCcw size={16} aria-hidden="true" /></button>
            <button type="button" className="btn btn-ghost btn-icon" onClick={() => setOpen(false)} aria-label="Close chat"><X size={18} aria-hidden="true" /></button>
          </header>
          <div className="echobot-log" role="log" aria-live="polite">
            {messages.map((m, i) => <p key={i} className={`echobot-msg ${m.role} ${m.error ? 'err' : ''}`}>{m.text}</p>)}
            {busy && <p className="echobot-msg bot typing" aria-label="EchoSign Bot is typing"><i /><i /><i /></p>}
            {messages.length === 1 && !busy && (
              <div className="echobot-ideas">{IDEAS.map((q) => <button key={q} type="button" className="pill" onClick={() => send(q)}>{q}</button>)}</div>
            )}
            <div ref={end} />
          </div>
          <form className="echobot-form" onSubmit={(e) => { e.preventDefault(); send(); }}>
            <label htmlFor="echobot-input" className="sr-only">Message EchoSign Bot</label>
            <input id="echobot-input" ref={input} className="input" value={text} maxLength={1000} placeholder="Ask anything…" onChange={(e) => setText(e.target.value)} autoComplete="off" />
            <button className="btn btn-primary btn-icon" disabled={busy || !text.trim()} aria-label="Send"><Send size={17} aria-hidden="true" /></button>
          </form>
        </section>
      )}
      <button type="button" className="echobot-fab" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={open ? 'Close EchoSign Bot' : 'Open EchoSign Bot'}>
        {open ? <X size={24} aria-hidden="true" /> : <LogoMark size={44} />}
      </button>
    </div>
  );
}
