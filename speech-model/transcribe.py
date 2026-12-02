"""Turn one audio file into text with a model (the original or your fine-tuned one).

    python transcribe.py --model models/whisper-tiny-ft --audio some.wav
"""
import argparse

import soundfile as sf
import torch
from transformers import pipeline


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--model', default='openai/whisper-tiny.en')
    ap.add_argument('--audio', required=True)
    args = ap.parse_args()

    asr = pipeline('automatic-speech-recognition', model=args.model, device=0 if torch.cuda.is_available() else -1)
    audio, rate = sf.read(args.audio, dtype='float32')
    if audio.ndim > 1:
        audio = audio.mean(axis=1)
    print(asr({'raw': audio, 'sampling_rate': rate})['text'].strip())


if __name__ == '__main__':
    main()
