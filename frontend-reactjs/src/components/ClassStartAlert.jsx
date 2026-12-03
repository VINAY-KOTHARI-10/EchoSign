// Tells a student the moment a teacher they have learned with opens a class: an in-app banner with a Join button, and a
// browser notification when the tab is in the background and the person allowed notifications.
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import { Bell, X } from 'lucide-react';
import { SOCKET_URL, getToken, refreshAccessToken } from '../api/client';
import { useAuth } from '../context/AuthContext';

const SHOW_MS = 90 * 1000;

export default function ClassStartAlert() {
  const { user, can } = useAuth();
  const navigate = useNavigate();
  const [alerts, setAlerts] = useState([]);
  const seen = useRef(new Set());
  const isTeacher = can('analytics.class'); // teachers and admins host classes; the alert is for students

  // Ask once, quietly, so the alert can reach a student whose tab is in the background.
  useEffect(() => {
    if (!user || isTeacher || typeof Notification === 'undefined' || Notification.permission !== 'default') return;
    const ask = () => { Notification.requestPermission().catch(() => {}); window.removeEventListener('pointerdown', ask); };
    window.addEventListener('pointerdown', ask, { once: true });
    return () => window.removeEventListener('pointerdown', ask);
  }, [user, isTeacher]);

  useEffect(() => {
    if (!user || isTeacher) return undefined;
    const socket = io(SOCKET_URL, { auth: (cb) => cb({ token: getToken() }), withCredentials: true, reconnectionDelayMax: 10000 });
    socket.on('connect_error', async (err) => {
      if (/authentication/i.test(err.message) && (await refreshAccessToken())) setTimeout(() => socket.connect(), 500);
    });
    socket.on('class:started', (a) => {
      if (!a?.code || seen.current.has(a.code)) return;
      seen.current.add(a.code);
      setAlerts((list) => [...list, a]);
      setTimeout(() => setAlerts((list) => list.filter((x) => x.code !== a.code)), SHOW_MS);
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.hidden) {
        const n = new Notification('Class started', { body: `${a.title}${a.hostName ? ` with ${a.hostName}` : ''} is live. Tap to join.`, tag: `class-${a.code}` });
        n.onclick = () => { window.focus(); navigate(`/classroom/${a.code}`); n.close(); };
      }
    });
    return () => socket.disconnect();
  }, [user, isTeacher, navigate]);

  if (!alerts.length) return null;
  const dismiss = (code) => setAlerts((list) => list.filter((x) => x.code !== code));
  return (
    <div style={{ position: 'fixed', top: 16, right: 16, zIndex: 60, display: 'grid', gap: 10, maxWidth: 'min(380px, calc(100vw - 32px))' }} role="status" aria-live="assertive">
      {alerts.map((a) => (
        <div key={a.code} className="card" style={{ padding: 16, boxShadow: '0 8px 28px rgba(40, 30, 120, .22)' }}>
          <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
            <Bell size={20} aria-hidden="true" style={{ marginTop: 2 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <b>Class started</b>
              <div className="muted" style={{ overflowWrap: 'anywhere' }}>{a.title}{a.hostName ? ` with ${a.hostName}` : ''} is live now.</div>
              <div className="row" style={{ gap: 8, marginTop: 10 }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => { dismiss(a.code); navigate(`/classroom/${a.code}`); }}>Join now</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => dismiss(a.code)}>Later</button>
              </div>
            </div>
            <button type="button" className="btn btn-ghost btn-icon" aria-label="Dismiss" onClick={() => dismiss(a.code)}><X size={16} aria-hidden="true" /></button>
          </div>
        </div>
      ))}
    </div>
  );
}
