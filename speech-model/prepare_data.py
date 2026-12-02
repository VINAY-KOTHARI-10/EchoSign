"""Check the clips and split them into train.csv and val.csv.

    python prepare_data.py --audio-dir data/my_voice --out data/prepared

Input:  a folder with audio files and a transcripts.tsv (file name <TAB> text, one clip per line).
Output: train.csv and val.csv with the columns `audio,text` (audio is an absolute path).
"""
import argparse
import csv
import os
import random

import soundfile as sf

MAX_SECONDS = 30.0  # Whisper looks at 30 seconds at a time


def read_pairs(audio_dir):
    tsv = os.path.join(audio_dir, 'transcripts.tsv')
    if not os.path.exists(tsv):
        raise SystemExit(f'Missing {tsv}. Each line: file name, a tab, then the text.')
    pairs, skipped = [], []
    for line_no, line in enumerate(open(tsv, encoding='utf-8'), 1):
        line = line.rstrip('\n')
        if not line.strip():
            continue
        if '\t' not in line:
            skipped.append((line_no, 'no tab between file name and text'))
            continue
        name, text = line.split('\t', 1)
        path = os.path.abspath(os.path.join(audio_dir, name.strip()))
        text = ' '.join(text.split())
        if not text:
            skipped.append((line_no, 'empty text'))
        elif not os.path.exists(path):
            skipped.append((line_no, f'missing file {name}'))
        else:
            try:
                seconds = sf.info(path).duration
            except Exception as err:  # unreadable audio
                skipped.append((line_no, f'cannot read {name}: {err}'))
                continue
            if seconds > MAX_SECONDS:
                skipped.append((line_no, f'{name} is {seconds:.0f}s, longer than {MAX_SECONDS:.0f}s'))
            else:
                pairs.append((path, text))
    return pairs, skipped


def write_csv(path, rows):
    with open(path, 'w', newline='', encoding='utf-8') as f:
        w = csv.writer(f)
        w.writerow(['audio', 'text'])
        w.writerows(rows)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--audio-dir', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--val-share', type=float, default=0.1)
    ap.add_argument('--seed', type=int, default=42)
    args = ap.parse_args()

    pairs, skipped = read_pairs(args.audio_dir)
    for line_no, why in skipped:
        print(f'skipped line {line_no}: {why}')
    if len(pairs) < 10:
        raise SystemExit(f'Only {len(pairs)} usable clips. Record more (100 or more is a good start).')

    random.Random(args.seed).shuffle(pairs)
    n_val = max(1, int(len(pairs) * args.val_share))
    val, train = pairs[:n_val], pairs[n_val:]
    os.makedirs(args.out, exist_ok=True)
    write_csv(os.path.join(args.out, 'train.csv'), train)
    write_csv(os.path.join(args.out, 'val.csv'), val)
    print(f'{len(train)} training clips, {len(val)} validation clips written to {args.out}')


if __name__ == '__main__':
    main()
