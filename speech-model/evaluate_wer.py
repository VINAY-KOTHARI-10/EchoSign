"""Compare the word error rate (WER) of one or more models on the same unseen clips.

    python evaluate_wer.py --val data/prepared/val.csv --models openai/whisper-tiny.en models/whisper-tiny-ft

Lower is better. Always compare the original model with your fine-tuned one on clips neither of them trained on.
"""
import argparse
import csv
import re

import jiwer
import soundfile as sf
import torch
from transformers import pipeline


def normalise(text):
    text = text.lower()
    text = re.sub(r"[^a-z0-9' ]+", ' ', text)
    return ' '.join(text.split())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--val', required=True)
    ap.add_argument('--models', nargs='+', required=True)
    args = ap.parse_args()

    rows = list(csv.DictReader(open(args.val, newline='', encoding='utf-8')))
    refs = [normalise(r['text']) for r in rows]
    device = 0 if torch.cuda.is_available() else -1

    print(f'{len(rows)} validation clips\n')
    for model in args.models:
        asr = pipeline('automatic-speech-recognition', model=model, device=device)
        hyps = []
        for r in rows:
            audio, rate = sf.read(r['audio'], dtype='float32')
            if audio.ndim > 1:
                audio = audio.mean(axis=1)
            hyps.append(normalise(asr({'raw': audio, 'sampling_rate': rate})['text']))
        wer = jiwer.wer(refs, hyps) * 100
        print(f'{model}: WER {wer:.1f}%')
        for ref, hyp in list(zip(refs, hyps))[:3]:
            print(f'   said: {ref}\n   got:  {hyp}')
        print()


if __name__ == '__main__':
    main()
