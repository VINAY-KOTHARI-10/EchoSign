// Who is in the class, and who has a hand up. Raised hands come first (in order) with a Lower button for the teacher.
import { memo, useState } from 'react';
import { Hand, Mic, Users, Video } from 'lucide-react';

const ROLE_TEXT = { HOST: 'Teacher', CAPTIONER: 'Captioner', STUDENT: 'Student' };
const PALETTE = [['#ede6ff', '#4b2cd6'], ['#dbeafe', '#1d4ed8'], ['#fce7f3', '#be185d'], ['#dcfce7', '#15803d'], ['#fef3c7', '#92400e'], ['#e0f2fe', '#0369a1']];
const colourOf = (name = '') => PALETTE[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % PALETTE.length];

function PeopleRail({ participants, hands, speakingKey, meId, canModerate, live, captionsActive, onLower, camKey }) {
  const [all, setAll] = useState(false);
  const speaking = new Set(speakingKey ? speakingKey.split(',') : []);
  const handIds = new Set(hands.map((h) => h.userId));
  const camIds = new Set(camKey ? camKey.split(',') : []);
  const sorted = [...participants].sort((a, b) => (a.role === 'HOST' ? -1 : 0) - (b.role === 'HOST' ? -1 : 0));
  const shown = all ? sorted : sorted.slice(0, 6);
  const students = participants.filter((p) => p.role !== 'HOST').length;

  return (
    <section className="card rail-card people-card" id="hand-panel" aria-labelledby="people-h">
      <div className="row between">
        <h2 id="people-h" className="rail-title"><Users size={18} aria-hidden="true" /> People <span className="muted-count">{participants.length}</span></h2>
        <span className={`mini-chip ${!live ? 'off' : captionsActive ? 'ok' : 'info'}`}>{!live ? 'Offline' : captionsActive ? 'Captions on' : 'Waiting for speech'}</span>
      </div>
      <p className="rail-sub">{students} {students === 1 ? 'student' : 'students'} connected</p>

      {hands.length > 0 && (
        <div className="hand-queue" role="region" aria-label="Raised hands">
          <h3><Hand size={15} aria-hidden="true" /> Raised hands · {hands.length}</h3>
          <ol>
            {hands.map((h, i) => (
              <li key={h.userId}>
                <span className="rank">{i + 1}</span>
                <b>{h.username}{h.userId === meId && ' (you)'}</b>
                {canModerate && <button type="button" className="btn btn-outline btn-sm" onClick={() => onLower(h.userId)} aria-label={`Lower the hand of ${h.username}`}>Lower</button>}
              </li>
            ))}
          </ol>
        </div>
      )}

      {participants.length === 0 ? <p className="muted" style={{ fontSize: 14, padding: '8px 0' }}>Nobody is connected yet.</p> : (
        <ul className="part-list">
          {shown.map((p) => {
            const [bg, fg] = colourOf(p.username);
            return (
              <li key={p.userId}>
                <span className="part-avatar" style={{ background: bg, color: fg }} aria-hidden="true">{(p.username || '?')[0].toUpperCase()}</span>
                <span style={{ minWidth: 0, flex: 1 }}>
                  <span className="part-name">{p.username}{p.userId === meId && ' (you)'}</span>
                  <span className="part-role">{ROLE_TEXT[p.role] || 'Student'}</span>
                </span>
                {camIds.has(p.userId) && <span className="part-icon" title="Camera shared with you" role="img" aria-label="Camera shared"><Video size={18} /></span>}
                {handIds.has(p.userId) ? <span className="part-icon" title="Hand raised" role="img" aria-label="Hand raised"><Hand size={18} /></span>
                  : speaking.has(p.userId) ? <span className="part-icon" title="Speaking" role="img" aria-label="Speaking"><Mic size={18} /></span> : null}
              </li>
            );
          })}
        </ul>
      )}
      {participants.length > 6 && <button type="button" className="rail-link" onClick={() => setAll((v) => !v)}>{all ? 'Show fewer' : `Show all ${participants.length}`}</button>}
    </section>
  );
}
export default memo(PeopleRail);
