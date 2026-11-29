import { useCallback, useEffect, useRef, useState } from 'react';
import { createMesh } from '../../../lib/meet/mesh';
import { cameraMessage } from '../../../lib/signSession';

// Student cameras in a live class.
//   A student can switch "Share my camera" on. Only the teacher (and administrators) ever receive that video: it goes straight
//   from the student's device to theirs (WebRTC); the server only keeps the list of who is sharing and passes the connection messages.
//   A teacher / admin (`canView`) gets `streams`: { userId: MediaStream } for every student who is sharing right now.
export default function useClassCameras({ code, socketRef, cams, canView, iceServers, userId, live }) {
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState('');
  const [localStream, setLocalStream] = useState(null);
  const [streams, setStreams] = useState({});
  const ref = useRef({ mesh: null, stream: null, called: new Set() });
  const iceRef = useRef(iceServers);
  iceRef.current = iceServers;

  const send = useCallback((to, data) => socketRef.current?.emit('class:cam:signal', { code, to, data }), [socketRef, code]);

  // ── Student side: share my camera ──
  const stopShare = useCallback(() => {
    const r = ref.current;
    r.mesh?.closeAll(); r.mesh = null;
    r.stream?.getTracks().forEach((t) => t.stop()); r.stream = null;
    setLocalStream(null); setSharing(false);
    socketRef.current?.emit('class:cam:share', { code, on: false });
  }, [socketRef, code]);

  const startShare = useCallback(async () => {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia) { setError(cameraMessage(null, window.isSecureContext)); return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { width: 480, height: 360, facingMode: 'user' }, audio: false }); }
    catch (err) { setError(cameraMessage(err, window.isSecureContext)); return; }
    const r = ref.current;
    r.stream = stream;
    r.mesh = createMesh({
      createConnection: () => new RTCPeerConnection({ iceServers: iceRef.current || [] }),
      send, getLocalStream: () => r.stream, onRemoteStream: () => {}, onPeerGone: () => {},
    });
    // If the camera is unplugged or taken by another app, switch sharing off instead of showing a frozen picture.
    stream.getVideoTracks()[0]?.addEventListener('ended', () => stopShare());
    setLocalStream(stream); setSharing(true);
    socketRef.current?.emit('class:cam:share', { code, on: true });
  }, [send, socketRef, code, stopShare]);

  // After a reconnect the server has forgotten the share; say it again.
  useEffect(() => { if (live && sharing) socketRef.current?.emit('class:cam:share', { code, on: true }); }, [live]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Teacher / admin side: receive the students who share ──
  useEffect(() => {
    if (!canView) return undefined;
    const r = ref.current;
    r.mesh = createMesh({
      createConnection: () => { const pc = new RTCPeerConnection({ iceServers: iceRef.current || [] }); pc.addTransceiver('video', { direction: 'recvonly' }); return pc; },
      send, getLocalStream: () => null,
      onRemoteStream: (id, s) => setStreams((cur) => ({ ...cur, [id]: s })),
      onPeerGone: (id) => { r.called.delete(id); setStreams((cur) => { const next = { ...cur }; delete next[id]; return next; }); },
    });
    return () => { r.mesh?.closeAll(); r.mesh = null; r.called.clear(); setStreams({}); };
  }, [canView, send]);

  useEffect(() => {
    if (!canView) return;
    const r = ref.current;
    if (!r.mesh) return;
    const ids = new Set((cams || []).map((c) => c.userId).filter((id) => id !== userId));
    ids.forEach((id) => { if (!r.called.has(id)) { r.called.add(id); r.mesh.callPeer(id).catch(() => r.called.delete(id)); } });
    [...r.called].forEach((id) => { if (!ids.has(id)) { r.called.delete(id); r.mesh.remove(id); } });
  }, [cams, canView, userId, streams]);

  // ── Connection messages from the other side (both roles) ──
  const onSignal = useCallback((m) => { ref.current.mesh?.handleSignal(m.from, m.data).catch(() => {}); }, []);

  useEffect(() => () => {
    const r = ref.current;
    r.mesh?.closeAll(); r.stream?.getTracks().forEach((t) => t.stop());
  }, []);

  return { sharing, startShare, stopShare, error, localStream, streams, onSignal };
}
