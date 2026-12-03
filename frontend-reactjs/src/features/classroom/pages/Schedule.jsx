import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, Clock, Copy, Radio } from 'lucide-react';
import * as api from '../../../api';
import { getData } from '../../../lib/axiosClient';
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from '../../../components/ui';

const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const dayDiff = (d) => Math.round((startOfDay(d) - startOfDay(new Date())) / 86400000);
const dayLabel = (d) => {
  const n = dayDiff(d);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  return new Date(d).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' });
};
const timeOf = (d) => new Date(d).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const until = (d) => {
  const mins = Math.max(0, Math.round((new Date(d) - Date.now()) / 60000));
  if (mins < 60) return `in ${mins} min`;
  const h = Math.floor(mins / 60);
  return h < 24 ? `in ${h} h ${mins % 60} min` : `in ${Math.round(h / 24)} days`;
};

// Teachers see their own live and scheduled classes in time order. Students see the classes that are live for them right now.
export default function Schedule() {
  const { can } = useAuth();
  const toast = useToast();
  const isTeacher = can('analytics.class');

  const query = useQuery({
    queryKey: ['schedule', isTeacher ? 'teacher' : 'student'],
    refetchInterval: 60 * 1000,
    queryFn: async () => (isTeacher
      ? (await api.classrooms.mine()).data.classrooms.filter((c) => c.active)
      : (await getData('/classrooms/attended', { page: 1 })).classes.filter((c) => c.active)),
  });

  const rows = query.data || [];
  const now = Date.now();
  const live = rows.filter((c) => !c.scheduledAt || new Date(c.scheduledAt).getTime() <= now);
  const upcoming = rows.filter((c) => c.scheduledAt && new Date(c.scheduledAt).getTime() > now)
    .sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
  const groups = [];
  upcoming.forEach((c) => {
    const label = dayLabel(c.scheduledAt);
    const g = groups.find((x) => x.label === label);
    if (g) g.items.push(c); else groups.push({ label, items: [c] });
  });
  const copyCode = (code) => { navigator.clipboard?.writeText(code).then(() => toast('Class code copied', 'success')).catch(() => {}); };

  return (
    <>
      <PageHeader icon={CalendarDays} title="Schedule" subtitle={isTeacher ? 'Your classes that are live now and the ones coming up, in time order.' : 'Classes that are live for you right now.'} />
      {query.error && !query.data ? <div className="card"><ErrorState message={query.error.message} onRetry={() => query.refetch()} /></div>
        : !query.data ? <div className="card"><LoadingState label="Loading the schedule…" /></div>
          : (
            <div className="stack">
              <section className="card" aria-labelledby="live-h">
                <h2 id="live-h" className="card-title"><Radio size={18} aria-hidden="true" /> Live now</h2>
                {live.length === 0 ? <p className="muted">No class is live right now.</p> : (
                  <ul className="list-rows plain-grid">
                    {live.map((c) => (
                      <li key={c.code} className="row between wrap" style={{ gap: 12 }}>
                        <div style={{ minWidth: 0 }}>
                          <b>{c.title}</b> <StatusBadge status="live">Live</StatusBadge>
                          <div className="muted mono" style={{ fontSize: 13 }}>{c.code}{c.teacher ? ` · ${c.teacher}` : ''}</div>
                        </div>
                        <div className="row" style={{ gap: 8 }}>
                          {isTeacher && <button type="button" className="btn btn-ghost btn-sm" onClick={() => copyCode(c.code)}><Copy size={15} aria-hidden="true" /> Copy code</button>}
                          <Link to={`/classroom/${c.code}`} className="btn btn-primary btn-sm">{isTeacher ? 'Open' : 'Join now'}</Link>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {isTeacher ? (
                <section className="card" aria-labelledby="up-h">
                  <h2 id="up-h" className="card-title"><Clock size={18} aria-hidden="true" /> Upcoming</h2>
                  {groups.length === 0 ? (
                    <EmptyState icon={CalendarDays} title="Nothing scheduled" action={<Link to="/classroom" className="btn btn-primary btn-sm" style={{ marginTop: 14 }}>Schedule a class</Link>}>
                      Set a start time when you create a class and it shows up here. Classes need to be at least an hour apart.
                    </EmptyState>
                  ) : groups.map((g) => (
                    <div key={g.label} style={{ marginBottom: 18 }}>
                      <h3 style={{ fontSize: 15, margin: '0 0 8px' }}>{g.label}</h3>
                      <ul className="list-rows plain-grid">
                        {g.items.map((c) => (
                          <li key={c.code} className="row between wrap" style={{ gap: 12 }}>
                            <div style={{ minWidth: 0 }}>
                              <b>{timeOf(c.scheduledAt)}</b> · {c.title}
                              <div className="muted" style={{ fontSize: 13 }}><span className="mono">{c.code}</span> · starts {until(c.scheduledAt)}</div>
                            </div>
                            <div className="row" style={{ gap: 8 }}>
                              <button type="button" className="btn btn-ghost btn-sm" onClick={() => copyCode(c.code)}><Copy size={15} aria-hidden="true" /> Copy code</button>
                              <Link to={`/classroom/${c.code}`} className="btn btn-outline btn-sm">Open / edit</Link>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </section>
              ) : (
                <p className="muted">You will get a "Class started" alert here when one of your teachers opens a class. Use the class code from your teacher to join anything else from the Classroom page.</p>
              )}
            </div>
          )}
    </>
  );
}
