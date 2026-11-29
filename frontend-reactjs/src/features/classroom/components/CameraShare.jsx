// For students: share your camera with the teacher, if you want to. It is off until you switch it on, and you can stop at any time.
import { memo } from 'react';
import { Video, VideoOff } from 'lucide-react';

function CameraShare({ sharing, onStart, onStop, error, live, canViewCount }) {
  return (
    <section className="card rail-card share-card" aria-labelledby="share-h">
      <div className="row between">
        <h2 id="share-h" className="rail-title"><Video size={18} aria-hidden="true" /> Your video</h2>
        <span className={`mini-chip ${sharing ? 'ok' : 'off'}`}>{sharing ? 'Shared' : 'Off'}</span>
      </div>
      <p className="rail-sub" style={{ marginBottom: 10 }}>
        {sharing ? 'Your teacher can see your camera right now. Nobody else can.' : 'You can share your camera with your teacher. It is your choice, and only the teacher can see it.'}
      </p>
      <button type="button" className={`btn btn-block ${sharing ? 'btn-outline' : 'btn-primary'}`} disabled={!live} onClick={sharing ? onStop : onStart} aria-pressed={sharing}>
        {sharing ? <><VideoOff size={18} aria-hidden="true" /> Stop sharing</> : <><Video size={18} aria-hidden="true" /> Share my camera</>}
      </button>
      {error && <p className="error-text" role="alert" style={{ margin: '8px 0 0' }}>{error}</p>}
    </section>
  );
}
export default memo(CameraShare);
