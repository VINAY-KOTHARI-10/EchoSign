import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, CalendarClock, Camera, Copy, Hand, HelpCircle, Languages, Maximize2, Mic, Minimize2, Settings2, Share2, Square, WifiOff } from 'lucide-react';
import * as api from '@/services';
import { langBcp, langName } from '@/lib';
import { useLanguages } from '@/lib/languages';
import { alertReason } from '@/lib/captions';
import useCaptionRoom from '@/features/classroom/hooks/useCaptionRoom';
import useClassCameras from '@/features/classroom/hooks/useClassCameras';
import useDisplayPrefs, { FONTS, THEMES } from '@/hooks/useDisplayPrefs';
import usePacedCaptions from '@/features/classroom/hooks/usePacedCaptions';
import useRecorder from '@/hooks/useRecorder';
import useSignRecognition from '@/features/signs/hooks/useSignRecognition';
import useSpeech, { SPEECH_PRIVACY } from '@/hooks/useSpeech';
import useTranslation, { translationKey } from '@/features/classroom/hooks/useTranslation';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useUiPrefs } from '@/hooks/useUiPrefs';
import AskPanel from '@/features/classroom/components/AskPanel';
import CameraShare from '@/features/classroom/components/CameraShare';
import CaptionStage from '@/features/classroom/components/CaptionStage';
import StageCams from '@/features/classroom/components/StageCams';
import DisplayPanel from '@/features/classroom/components/DisplayPanel';
import InsightsPanel from '@/features/classroom/components/InsightsPanel';
import ControlDock from '@/features/classroom/components/ControlDock';
import PeopleRail from '@/features/classroom/components/PeopleRail';
import SettingsPanel from '@/features/classroom/components/SettingsPanel';
import { SignCamera, SignGuide } from '@/features/classroom/components/SignPanel';
import SummaryPanel from '@/features/classroom/components/SummaryPanel';
import TranscriptPanel from '@/features/classroom/components/TranscriptPanel';
import TypeBar from '@/features/classroom/components/TypeBar';
import { LoadingState, Modal, StatusBadge, TabPanel, Tabs, useConfirm } from '@/components/app/ui';

const AUTO_SEND_MS = 3500;
// "hello world" -> "Hello world"
const sentenceCase = (w) => { const t = w.trim().toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1); };

const ALERT_TEXT = { name: 'Your name was mentioned', word: 'One of your alert words was said', question: 'A question was asked' };

export default function ClassroomRoom() {
  const langs = useLanguages();
  const { code } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const mainRef = useRef(null); // the caption stage, its controls and the typing bar: this is what goes full screen

  const [prefs, updatePrefs, resetPrefs] = useDisplayPrefs();
  const [tab, setTab] = useState('live');
  const [focusId, setFocusId] = useState(null);
  const [alertInfo, setAlertInfo] = useState(null);
  const [paused, setPaused] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [displayOpen, setDisplayOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [isFull, setIsFull] = useState(false);
  const resumeRef = useRef({ mic: false, cam: false });
  const { ui } = useUiPrefs();
  const [announcement, setAnnouncement] = useState(''); // read out by screen readers when the preference is on

  // ── Alerts: flash / vibrate when something addressed to me is captioned ──
  const onIncoming = useCallback((cap) => {
    if (cap.speakerId === user.id) return;
    if (ui.announceCaptions) setAnnouncement(`${cap.speakerName}: ${cap.text}`);
    const words = prefs.alerts.words.split(',').map((w) => w.trim()).filter(Boolean);
    const reason = alertReason(cap.text, { username: prefs.alerts.name ? user.username : '', words, question: prefs.alerts.question });
    if (!reason) return;
    setAlertInfo({ reason, text: cap.text, who: cap.speakerName, at: Date.now() });
    if (prefs.alerts.vibrate && navigator.vibrate) navigator.vibrate([200, 100, 200]);
  }, [prefs.alerts, user.id, user.username, ui.announceCaptions]);
  useEffect(() => {
    if (!alertInfo) return undefined;
    const t = setTimeout(() => setAlertInfo(null), 4000);
    return () => clearTimeout(t);
  }, [alertInfo]);

  const rm = useCaptionRoom(code, { userId: user.id, onIncoming, onNotice: toast });
  const { room, meta, captions, live, ended } = rm;

  // Saved language preference (Profile): translate into the person's native language by default, once.
  const nativeApplied = useRef(false);
  useEffect(() => {
    if (nativeApplied.current || !room?.language) return;
    nativeApplied.current = true;
    let hasSaved = true;
    try { hasSaved = localStorage.getItem('lw_cc_prefs') !== null; } catch { /* storage unavailable: leave settings alone */ }
    const native = user.profile?.nativeLanguage;
    if (hasSaved || !native || native === room.language) return;
    const name = langs.find((l) => l.code === native)?.name;
    if (name) updatePrefs({ translateTo: name });
  }, [room?.language, user.profile?.nativeLanguage, updatePrefs]);
  const customGestures = room?.customGestures || [];

  // Student cameras: students may share theirs; only the teacher and administrators receive them.
  const camsApi = useClassCameras({ code, socketRef: rm.socketRef, cams: rm.cams, canView: rm.canViewCams, iceServers: rm.iceServers, userId: user.id, live });
  rm.camSignalRef.current = camsApi.onSignal;
  const camNames = useMemo(() => Object.fromEntries((rm.cams || []).map((c) => [c.userId, c.username])), [rm.cams]);
  const camKey = rm.canViewCams ? (rm.cams || []).map((c) => c.userId).join(',') : '';

  const paced = usePacedCaptions(captions, prefs.paceWpm, Boolean(room));
  const { translations, statusOf: translationStatus, summary: translationSummary, error: translationError, retry: retryTranslation } = useTranslation(code, captions, prefs.translateTo);
  const recorder = useRecorder();

  // ── Speech → text ────────────────────────────────────────────────────────
  // `myDraft` is the words still being spoken. Once the browser finalises a sentence it is sent as a caption
  // and the draft is cleared, so the same words are never shown twice.
  const [myDraft, setMyDraft] = useState('');
  const speech = useSpeech(langBcp(room?.language || 'en'), {
    keepAlive: true,
    onResult: ({ text, isFinal }) => {
      if (!text) return;
      if (isFinal) { setMyDraft(''); rm.sendCaption(text, 'SPEECH'); }
      else { setMyDraft(text); rm.sendInterim(text, 'SPEECH'); }
    },
  });
  useEffect(() => { if (!speech.listening) setMyDraft(''); }, [speech.listening]);

  // ── Sign → text ──────────────────────────────────────────────────────────
  const [signMode, setSignMode] = useState('letters'); // 'letters' | 'phrases'
  const [word, setWord] = useState('');                // letters spelled so far
  const [autoSend, setAutoSend] = useState(true);
  const onLetter = useCallback(({ letter, replacePrevious }) => {
    setWord((w) => (replacePrevious ? w.slice(0, -1) : w) + letter);
  }, []);
  const sign = useSignRecognition({
    mode: signMode, customGestures, onLetter,
    onGesture: (g) => {
      rm.sendCaption(g.phrase, 'SIGN');
      if (g.id === 'Pointing_Up') rm.raiseHand(true); // "I have a question" also raises a hand
    },
  });
  const sendWord = useCallback(() => {
    if (!word.trim()) return;
    rm.sendCaption(sentenceCase(word), 'SIGN');
    setWord('');
  }, [word, rm.sendCaption]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!autoSend || !word.trim()) return undefined;
    const t = setTimeout(sendWord, AUTO_SEND_MS);
    return () => clearTimeout(t);
  }, [word, autoSend, sendWord]);

  // ── Pause / resume / restart ─────────────────────────────────────────────
  const pause = () => {
    resumeRef.current = { mic: speech.listening, cam: sign.status === 'running' || sign.status === 'loading' };
    speech.stop(); sign.stop(); setPaused(true);
  };
  const resume = () => {
    if (resumeRef.current.mic) speech.start();
    if (resumeRef.current.cam) sign.start();
    setPaused(false);
  };
  // Restart = stop and start the microphone again (useful when the browser's recogniser stalls).
  const restart = () => {
    setPaused(false);
    if (speech.listening) { speech.stop(); setTimeout(() => speech.start(), 500); } else speech.start();
  };

  const theme = THEMES.find((t) => t.id === prefs.theme) || THEMES[0];
  const copy = async (text, msg) => {
    try { await navigator.clipboard.writeText(text); toast(msg, 'success'); } catch { toast(text, 'info'); }
  };
  useEffect(() => {
    const on = () => setIsFull(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  // Full screen shows the captions together with their controls, so nothing needed during class is hidden.
  const fullscreen = () => {
    const el = mainRef.current;
    if (!el) return;
    if (document.fullscreenElement) document.exitFullscreen(); else el.requestFullscreen?.().catch(() => toast('Full screen is not available here', 'error'));
  };
  const startCaptioning = () => { setPaused(false); speech.start(); };
  const cameraOn = sign.status === 'running' || sign.status === 'loading';
  const toggleCamera = () => { if (cameraOn) sign.stop(); else { setPaused(false); sign.start(); } };
  const myHandPosition = rm.hands.findIndex((h) => h.userId === user.id);
  const toggleHand = () => rm.raiseHand(myHandPosition < 0);
  const shareLink = () => copy(`${window.location.origin}/classroom/${code}`, 'Join link copied');
  const sendTyped = useCallback((t) => rm.sendCaption(t, 'TEXT'), [rm.sendCaption]); // eslint-disable-line react-hooks/exhaustive-deps
  const canEditCaption = useCallback((c) => meta.canModerate || c.speakerId === user.id, [meta.canModerate, user.id]);
  const openGuide = useCallback(() => setGuideOpen(true), []);

  const endClass = async () => {
    const ok = await confirm({ title: 'End this class?', body: 'Captioning stops for everyone. The transcript stays available and you can reopen the class later.', confirmLabel: 'End class', danger: true });
    if (!ok) return;
    try { speech.stop(); sign.stop(); await api.classrooms.end(code); rm.setEnded(true); setPaused(false); }
    catch (err) { toast(err.message, 'error'); }
  };

  const downloadTranscript = async () => {
    try {
      const { blob, filename } = await api.classrooms.exportFile(code, 'txt');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err) {
      // A connection that drops part-way through a long transcript surfaces as a bare network error; say what it means.
      toast(/network|fetch|aborted|interrupted|failed to/i.test(err.message || '') ? 'The download was interrupted, so the file is incomplete. Please try again.' : err.message, 'error');
    }
  };

  const onEdit = useCallback(async (id, text) => {
    const res = await api.classrooms.editCaption(code, id, text);
    rm.replaceCaption(res.data.caption);
  }, [code, rm.replaceCaption]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveGestures = async (list) => {
    const res = await api.classrooms.update(code, { customGestures: list });
    rm.setRoom((r) => ({ ...r, customGestures: res.data.classroom.customGestures }));
  };

  const jumpTo = (id) => { setTab('live'); setFocusId(null); setTimeout(() => setFocusId(id), 60); };
  const showHands = () => { setTab('live'); setTimeout(() => document.getElementById('hand-panel')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 120); };

  const studentCount = rm.participants.filter((p) => p.role !== 'HOST').length;
  const tabs = useMemo(() => [
    { id: 'live', label: 'Live Caption' },
    { id: 'transcript', label: 'Transcript' },
    { id: 'summary', label: 'Summary' },
    { id: 'ask', label: 'Ask' },
    ...(meta.canModerate ? [{ id: 'students', label: `Students (${studentCount})` }] : []),
    ...(meta.isHost ? [{ id: 'settings', label: 'Settings' }] : []),
  ], [meta.canModerate, meta.isHost, studentCount]);

  if (rm.error) {
    return (
      <div className="card center" style={{ maxWidth: 480, margin: '60px auto' }} role="alert">
        <h1 style={{ fontSize: 22 }}>Can’t open this class</h1><p className="muted" style={{ margin: '8px 0 18px' }}>{rm.error}</p>
        <Link to="/classroom" className="btn btn-primary">Back to classroom</Link>
      </div>
    );
  }
  if (!room) return <LoadingState label="Opening class…" />;

  const scheduledSoon = room.scheduledAt && new Date(room.scheduledAt) > new Date();
  const when = new Date(room.scheduledAt || room.createdAt);
  const dateText = when.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  const timeText = when.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  // ── status strip ──
  const speechOn = speech.listening && !paused;
  const signOn = sign.status === 'running' && !paused;
  const signCurrent = sign.current;
  const mic = !speech.supported ? { tone: 'off', text: 'Not supported' } : paused ? { tone: 'warn', text: 'Paused' }
    : speech.error ? { tone: 'error', text: 'Unavailable' } : speechOn ? { tone: 'ok', text: 'Active' } : { tone: 'off', text: 'Off' };
  const cam = paused ? { tone: 'warn', text: 'Paused' } : sign.status === 'error' ? { tone: 'error', text: 'Unavailable' }
    : sign.status === 'loading' ? { tone: 'info', text: 'Starting…' } : signOn ? { tone: 'info', text: signCurrent ? `Detected ${signCurrent.letter || signCurrent.phrase}` : 'Detecting…' } : { tone: 'off', text: 'Off' };
    const capturing = speech.listening || sign.status === 'running' || sign.status === 'loading';
  const speakingKey = [...new Set([...rm.participants.filter((p) => rm.isSpeaking(p.userId)).map((p) => p.userId), ...(speechOn ? [user.id] : [])])].join(',');

  return (
    <>
      {alertInfo && prefs.alerts.flash && <div className="alert-flash" aria-hidden="true" key={alertInfo.at} />}
      {alertInfo && (
        <div className="alert-banner" role="alert">
          <b>{ALERT_TEXT[alertInfo.reason]}</b><span>{alertInfo.who}: “{alertInfo.text}”</span>
        </div>
      )}

      {/* ── Header ───────────────────────────────────────────── */}
      <header className="room-head">
        <div className="room-id">
          <button type="button" className="icon-btn sm" onClick={() => navigate('/classroom')} aria-label="Back to all classes"><ArrowLeft size={18} aria-hidden="true" /></button>
          <div style={{ minWidth: 0 }}>
            <h1>{room.title}</h1>
            <div className="room-meta">
              <span className="row" style={{ gap: 5 }}><CalendarClock size={14} aria-hidden="true" /> {dateText}, {timeText}</span>
              <span className="sep" aria-hidden="true">•</span>
              <span>Teacher: <b style={{ color: 'var(--ink)' }}>{room.host?.username || '—'}</b></span>
              <span className="sep" aria-hidden="true">•</span>
              <span>{langName(room.language)}</span>
            </div>
          </div>
        </div>
        <div className="room-actions">
          <span className="code-pill">Code <b>{room.code}</b>
            <button type="button" onClick={() => copy(room.code, 'Class code copied')} aria-label={`Copy class code ${room.code.split('').join(' ')}`}><Copy size={15} aria-hidden="true" /></button>
            <button type="button" onClick={shareLink} aria-label="Copy the join link" title="Copy the join link"><Share2 size={15} aria-hidden="true" /></button></span>
          <span className={`pill-live ${live ? '' : 'off'}`} role="status">
            {live ? <><span className="pulse-dot" aria-hidden="true" /> Live</> : ended ? 'Ended' : rm.connection === 'offline' ? 'Offline' : rm.connection === 'reconnecting' ? 'Reconnecting…' : 'Connecting…'}
          </span>
          {meta.role === 'CAPTIONER' && <StatusBadge status="ok">Captioner</StatusBadge>}
          {meta.canModerate && (
            <button type="button" className="icon-btn sm" onClick={showHands} aria-label={rm.hands.length ? `${rm.hands.length} raised ${rm.hands.length === 1 ? 'hand' : 'hands'}. Show the list` : 'No raised hands'}>
              <Hand size={19} aria-hidden="true" />{rm.hands.length > 0 && <span className="count-badge" aria-hidden="true">{rm.hands.length}</span>}
            </button>
          )}
          <button type="button" className="icon-btn sm" onClick={() => setHelpOpen(true)} aria-label="Help for this class"><HelpCircle size={19} aria-hidden="true" /></button>
          {meta.isHost && !ended
            ? <button type="button" className="btn btn-primary" onClick={endClass}><Square size={15} aria-hidden="true" /> End class</button>
            : <button type="button" className="btn btn-outline" onClick={() => navigate('/classroom')}>{ended ? 'Close' : 'Leave class'}</button>}
        </div>
      </header>

      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{announcement}</div>
      {!ended && rm.connection !== 'online' && (
        <div className="conn-banner" role="status">
          <WifiOff size={18} aria-hidden="true" />
          <span>{rm.connection === 'offline' ? 'You are offline. Captions you send are kept and will be sent when you reconnect.'
            : rm.connection === 'reconnecting' ? 'Reconnecting to the class. Captions you send are kept and retried.' : 'Connecting to the class…'}
            {rm.pending > 0 ? ` (${rm.pending} waiting to send)` : ''}</span>
        </div>
      )}
      {!ended && rm.connection === 'online' && rm.pending > 0 && <div className="conn-banner info" role="status">Sending {rm.pending} {rm.pending === 1 ? 'caption' : 'captions'}…</div>}
      {rm.outbox.pending > 0 && !rm.outbox.persistent && (
        <div className="conn-banner" role="status">
          <AlertTriangle size={18} aria-hidden="true" />
          <span>{rm.outbox.storageProblem === 'quota' ? 'This device is out of storage space.' : rm.outbox.storageProblem === 'limit' ? 'Too many captions are waiting.' : 'Captions cannot be saved on this device.'} Captions waiting to send will be lost if you close or refresh this page.</span>
        </div>
      )}
      {rm.outbox.failed.length > 0 && (
        <div className="conn-banner outbox-failed" role="alert">
          <AlertTriangle size={18} aria-hidden="true" />
          <div style={{ flex: 1 }}>
            <strong>{rm.outbox.failed.length} {rm.outbox.failed.length === 1 ? 'caption was' : 'captions were'} not accepted by the server</strong>
            <ul className="outbox-list">
              {rm.outbox.failed.map((f) => (
                <li key={f.clientId}>
                  <span className="outbox-text">“{f.text.length > 80 ? `${f.text.slice(0, 80)}…` : f.text}”</span>
                  <span className="muted"> {f.error}</span>
                  <button className="btn btn-sm" onClick={() => rm.retryCaption(f.clientId)}>Retry</button>
                  <button className="btn btn-sm" onClick={() => rm.discardCaption(f.clientId)}>Discard</button>
                </li>
              ))}
            </ul>
            {rm.outbox.failed.length > 1 && <button className="btn btn-sm" onClick={rm.clearFailedCaptions}>Discard all</button>}
          </div>
        </div>
      )}
      {!ended && rm.outbox.pending === 0 && rm.outbox.failed.length === 0 && rm.outbox.delivered > 0 && <div className="conn-banner info" role="status">All captions sent.</div>}

      <Tabs variant="pill" tabs={tabs} value={tab} onChange={setTab} label="Classroom sections" idPrefix="room" />

      <TabPanel id="live" active={tab === 'live'} idPrefix="room">
        <div className="room-layout">
          <div className="room-main" ref={mainRef}>
            {/* ── Caption stage ─────────────────────────────── */}
            <section className="stage-card" style={{ background: theme.bg, color: theme.fg }} aria-label="Live captions">
              <div className="stage-head">
                <span className="stage-title"><span className={`live-dot ${live ? '' : 'off'}`} aria-hidden="true" /> Live captions</span>
                <div className="stage-chips" aria-live="polite">
                  <span className={`mini-chip on-dark ${mic.tone}`}><Mic size={13} aria-hidden="true" /> Mic {mic.text.toLowerCase()}</span>
                  <span className={`mini-chip on-dark ${cam.tone}`}><Camera size={13} aria-hidden="true" /> Camera {cam.text.toLowerCase()}</span>
                </div>
                <div className="stage-tools">
                  <span className="stage-lang">
                    <Languages size={16} aria-hidden="true" />
                    <label className="sr-only" htmlFor="stage-lang">Caption language</label>
                    <select id="stage-lang" className="stage-select" value={prefs.translateTo} onChange={(e) => updatePrefs({ translateTo: e.target.value })}>
                      <option value="">{langName(room.language)}</option>
                      {langs.filter((l) => l.code !== room.language).map((l) => <option key={l.code} value={l.name}>Translate: {l.name}</option>)}
                    </select>
                  </span>
                  {!isFull && <button type="button" className="stage-btn" onClick={() => setDisplayOpen(true)} aria-label="Caption display settings" title="Text size, colours, font, reading pace"><Settings2 size={18} aria-hidden="true" /></button>}
                  <button type="button" className="stage-btn" onClick={fullscreen} aria-label={isFull ? 'Exit full screen' : 'Full screen'} title={isFull ? 'Exit full screen' : 'Full screen'}>
                    {isFull ? <Minimize2 size={18} aria-hidden="true" /> : <Maximize2 size={18} aria-hidden="true" />}
                  </button>
                </div>
              </div>
              <div className="stage-body">
                <CaptionStage
                  captions={paced.visible} waiting={paced.waiting} interim={rm.interim}
                  draft={speech.listening ? myDraft : ''} draftName={user.username}
                  prefs={prefs} theme={theme} fontCss={FONTS[prefs.font]?.css}
                  keywords={room.keywords} translations={translations} translationKey={translationKey} translationStatus={translationStatus} translating={Boolean(prefs.translateTo)}
                  canEdit={canEditCaption} onEdit={onEdit} focusId={focusId}
                  emptyText={ended ? 'No captions were recorded.' : 'Captions appear here as soon as someone speaks, signs or types.'}
                />
                <StageCams viewers={camsApi.streams} names={camNames} self={isFull && cameraOn ? sign.videoRef.current?.srcObject || null : null} selfHint={sign.current ? (sign.current.letter || sign.current.phrase || '') : ''} />
              </div>
            </section>

            {speech.error && <div className="error-text" role="alert" style={{ margin: 0 }}>{speech.error}</div>}
            {!speech.supported && <p className="notice" style={{ margin: 0 }}>This browser cannot turn speech into text. Type captions below, use sign recognition, or open EchoSign in Chrome or Edge.</p>}

            {/* ── Controls ──────────────────────────────────── */}
            <ControlDock
              live={live} ended={ended} speech={speech} paused={paused} capturing={capturing} cameraOn={cameraOn}
              canRaise={!meta.isHost} raised={myHandPosition >= 0} handPosition={myHandPosition}
              onStartCaptioning={startCaptioning} onPause={pause} onResume={resume} onRestart={restart}
              onToggleCamera={toggleCamera} onToggleHand={toggleHand}
              onDownload={downloadTranscript} canDownload={captions.length > 0}
            />
            <TypeBar live={live} onSend={sendTyped} />
          </div>

          {/* ── Right rail ─────────────────────────────────── */}
          <aside className="room-rail" aria-label="Class details">
            <PeopleRail
              participants={rm.participants} hands={rm.hands} speakingKey={speakingKey} meId={user.id}
              canModerate={meta.canModerate} live={live} captionsActive={rm.captionsActive || speechOn} onLower={rm.lowerHand} camKey={camKey}
            />
            {!rm.canViewCams && <CameraShare sharing={camsApi.sharing} onStart={camsApi.startShare} onStop={camsApi.stopShare} error={camsApi.error} live={live} />}
            <SignCamera
              sign={sign} signMode={signMode} setSignMode={setSignMode} word={word} setWord={setWord}
              autoSend={autoSend} setAutoSend={setAutoSend} sendWord={sendWord} live={live} paused={paused} onOpenGuide={openGuide}
            />
          </aside>
        </div>
      </TabPanel>

      <TabPanel id="transcript" active={tab === 'transcript'} idPrefix="room">
        <TranscriptPanel room={room} liveCaptions={captions} onJump={jumpTo} canRecord={meta.canModerate} recorder={recorder} />
      </TabPanel>
      <TabPanel id="summary" active={tab === 'summary'} idPrefix="room">
        <SummaryPanel room={room} setRoom={rm.setRoom} canModerate={meta.canModerate} captionCount={captions.length} />
      </TabPanel>
      <TabPanel id="ask" active={tab === 'ask'} idPrefix="room">
        <AskPanel room={room} captionCount={captions.length} onJump={jumpTo} />
      </TabPanel>
      <TabPanel id="students" active={tab === 'students' && meta.canModerate} idPrefix="room">
        <InsightsPanel room={room} isHost={meta.isHost} active={live} />
      </TabPanel>
      <TabPanel id="settings" active={tab === 'settings' && meta.isHost} idPrefix="room">
        <SettingsPanel room={room} setRoom={rm.setRoom} ended={ended}
          onReopened={() => { rm.setRoom((r) => ({ ...r, active: true })); rm.setEnded(false); }} />
      </TabPanel>

      <Modal open={displayOpen} onClose={() => setDisplayOpen(false)} title="Display settings" wide>
        <DisplayPanel prefs={prefs} update={updatePrefs} reset={resetPrefs} translationError={prefs.translateTo ? translationError : ''} translationSummary={translationSummary} onRetryTranslation={retryTranslation} />
      </Modal>

      <Modal open={guideOpen} onClose={() => setGuideOpen(false)} title="Sign guide" wide>
        <SignGuide sign={sign} signMode={signMode} setSignMode={setSignMode} customGestures={customGestures} canManage={meta.isHost} onSaveGestures={saveGestures} />
      </Modal>

      <Modal open={helpOpen} onClose={() => setHelpOpen(false)} title="Using this class" wide>
        <ul className="plain-list" style={{ marginTop: 12 }}>
          <li><b>Start Captioning</b> turns on your microphone. Words appear for everyone; use <b>Restart</b> if they stop.</li>
          <li><b>Sign recognition</b> uses your camera (video stays on your device). Fingerspell letters or use the supported gestures.</li>
          <li><b>Type a caption</b> or tap a quick phrase if you can’t speak or sign.</li>
          <li><b>Raise hand</b> (next to the microphone button) puts you in the teacher’s queue. The teacher sees the queue under <b>People</b>.</li>
          <li>Change text size, colours, font and reading pace with the <b>sliders button</b> on the caption box, and pick a translation language beside it.</li>
          <li><b>Full screen</b> keeps the controls with the captions.</li>
          <li>{SPEECH_PRIVACY}</li>
          <li>Share the class code <b className="mono">{room.code}</b> so others can join.</li>
        </ul>
      </Modal>
    </>
  );
}
