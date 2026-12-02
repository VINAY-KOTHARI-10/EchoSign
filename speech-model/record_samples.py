"""Record your own voice reading a list of sentences, and write transcripts.tsv next to the clips.

    python record_samples.py --prompts prompts.example.txt --out data/my_voice

For each sentence: read it on screen, press Enter, speak, and it stops after --seconds. Re-run to add more; existing clips
are kept and numbering carries on.
"""
import argparse
import os

import numpy as np
import sounddevice as sd
import soundfile as sf

RATE = 16000  # Whisper expects 16 kHz


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--prompts', required=True, help='text file, one sentence per line')
    ap.add_argument('--out', required=True, help='folder for the .wav files and transcripts.tsv')
    ap.add_argument('--seconds', type=float, default=6.0, help='length of each recording')
    args = ap.parse_args()

    os.makedirs(args.out, exist_ok=True)
    tsv = os.path.join(args.out, 'transcripts.tsv')
    existing = sum(1 for _ in open(tsv, encoding='utf-8')) if os.path.exists(tsv) else 0
    sentences = [s.strip() for s in open(args.prompts, encoding='utf-8') if s.strip()]

    n = existing
    with open(tsv, 'a', encoding='utf-8') as out:
        for sentence in sentences:
            print(f'\nSay:  {sentence}')
            answer = input('Press Enter to record, s to skip, q to stop: ').strip().lower()
            if answer == 'q':
                break
            if answer == 's':
                continue
            audio = sd.rec(int(args.seconds * RATE), samplerate=RATE, channels=1, dtype='float32')
            sd.wait()
            audio = np.squeeze(audio)
            n += 1
            name = f'clip{n:04d}.wav'
            sf.write(os.path.join(args.out, name), audio, RATE)
            out.write(f'{name}\t{sentence}\n')
            out.flush()
            print(f'saved {name}')
    print(f'\nDone. {n} clips in {args.out}')


if __name__ == '__main__':
    main()
