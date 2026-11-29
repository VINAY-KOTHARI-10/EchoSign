// Small video tiles on the caption stage (so they are still there in full screen):
//   - the students who share their camera (only the teacher and administrators get these), and
//   - your own camera while the stage is full screen, so you can see yourself and what the camera is reading.
import { memo, useEffect, useRef } from 'react';
import { Video } from 'lucide-react';

function Tile({ stream, label, mirror, hint }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream || null; }, [stream]);
  return (
    <figure className="cam-tile">
      <video ref={ref} autoPlay playsInline muted style={mirror ? { transform: 'scaleX(-1)' } : undefined} aria-label={`${label} camera`} />
      <figcaption><span>{label}</span>{hint && <small>{hint}</small>}</figcaption>
    </figure>
  );
}

function StageCams({ viewers, names, self, selfHint }) {
  const ids = Object.keys(viewers || {});
  if (!ids.length && !self) return null;
  return (
    <div className="cam-col" role="group" aria-label="Cameras">
      {self && <Tile stream={self} label="You" mirror hint={selfHint} />}
      {ids.map((id) => <Tile key={id} stream={viewers[id]} label={names[id] || 'Student'} />)}
      {ids.length > 0 && <p className="cam-note"><Video size={12} aria-hidden="true" /> Only you can see these</p>}
    </div>
  );
}
export default memo(StageCams);
