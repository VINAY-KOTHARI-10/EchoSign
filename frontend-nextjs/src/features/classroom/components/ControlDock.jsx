// The control bar under the caption stage: everything a person does during class, with one icon per action.
import { Camera, CameraOff, Download, Hand, Mic, MicOff, Pause, Play, RotateCcw } from 'lucide-react';

export default function ControlDock({
  live, ended, speech, paused, capturing, cameraOn, canRaise, raised, handPosition,
  onStartCaptioning, onPause, onResume, onRestart, onToggleCamera, onToggleHand, onDownload, canDownload,
}) {
  return (
    <div className="dock" role="group" aria-label="Class controls">
      {!ended && (speech.listening
        ? <button type="button" className="btn btn-danger-soft" onClick={speech.stop}><MicOff size={18} aria-hidden="true" /> Stop captioning</button>
        : <button type="button" className="btn btn-primary" disabled={!live || !speech.supported} onClick={onStartCaptioning}><Mic size={18} aria-hidden="true" /> Start captioning</button>)}

      {!ended && (paused
        ? <button type="button" className="btn btn-outline btn-square" onClick={onResume} aria-label="Resume captions" title="Resume captions"><Play size={18} aria-hidden="true" /></button>
        : <button type="button" className="btn btn-outline btn-square" disabled={!capturing} onClick={onPause} aria-label="Pause captions" title="Pause captions"><Pause size={18} aria-hidden="true" /></button>)}

      {!ended && (
        <button type="button" className="btn btn-outline" disabled={!live} onClick={onToggleCamera} aria-pressed={cameraOn}>
          {cameraOn ? <CameraOff size={18} aria-hidden="true" /> : <Camera size={18} aria-hidden="true" />} {cameraOn ? 'Stop camera' : 'Camera'}
        </button>
      )}

      {canRaise && !ended && (
        <button type="button" className={`btn btn-outline btn-hand ${raised ? 'on' : ''}`} disabled={!live} onClick={onToggleHand} aria-pressed={raised}>
          <Hand size={18} aria-hidden="true" /> {raised ? `Lower hand #${handPosition + 1}` : 'Raise hand'}
        </button>
      )}

      <span className="dock-spacer" />
      {!ended && (
        <button type="button" className="btn btn-outline btn-square" disabled={!live || !speech.supported} onClick={onRestart} aria-label="Restart the microphone" title="Restart the microphone (use it if captions stop)"><RotateCcw size={18} aria-hidden="true" /></button>
      )}
      <button type="button" className="btn btn-outline btn-square" disabled={!canDownload} onClick={onDownload} aria-label="Download the transcript" title="Download the transcript"><Download size={18} aria-hidden="true" /></button>
    </div>
  );
}
