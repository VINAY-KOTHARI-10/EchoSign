# Speech-to-text training experiment

A small, separate project for **fine-tuning a pre-trained speech model (Whisper) on your own recordings** and measuring
whether it gets better. It is a learning and experiment folder.

> **Be honest about what this is.** The EchoSign app does **not** use anything from this folder. The live captions use the
> browser's built-in speech recognition (Chrome or Edge), and the Practice voice feedback calls Whisper on Groq.
> This folder only becomes "the model the app uses" if you build and connect it yourself.
> Describe it as an experiment ("I fine-tuned Whisper tiny on N of my own recordings and measured the word error rate"),
> and only quote numbers from a run you really did.

## What fine-tuning means
You do not train from nothing. You start from a model that already knows speech (Whisper) and continue training it on your
own audio plus the correct text, so it gets better on your voice, accent or vocabulary. The score that tells you whether it
helped is the **word error rate (WER)**: the share of words it gets wrong on audio it never trained on. Lower is better.

## Steps

### 0. Install (Python 3.10 or newer)
```powershell
cd speech-model
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```
Training on a CPU is slow. A free Google Colab GPU is much faster: upload this folder and run the same commands.

### 1. Record your own samples (or bring your own audio)
```powershell
python record_samples.py --prompts prompts.example.txt --out data/my_voice
```
It shows each sentence, records you saying it, and writes `data/my_voice/transcripts.tsv`.
Aim for at least 100 short clips (3 to 10 seconds) in a quiet room. More clips and more variety give a better result.

You can also use existing audio: put `.wav` files in a folder and a `transcripts.tsv` with one line per file:
```
clip001.wav<TAB>please repeat that
clip002.wav<TAB>I have a question
```

### 2. Turn them into train and validation files
```powershell
python prepare_data.py --audio-dir data/my_voice --out data/prepared
```
Creates `train.csv` and `val.csv` (90% and 10%) and skips any clip that is missing or longer than 30 seconds.

### 3. Fine-tune
```powershell
python train_whisper.py --train data/prepared/train.csv --val data/prepared/val.csv --base openai/whisper-tiny.en --out models/whisper-tiny-ft --steps 500
```

### 4. Measure: did it improve?
```powershell
python evaluate_wer.py --val data/prepared/val.csv --models openai/whisper-tiny.en models/whisper-tiny-ft
```
It prints the WER of the original model and your fine-tuned one on the same unseen clips. Report both.

### 5. Try it
```powershell
python transcribe.py --model models/whisper-tiny-ft --audio some.wav
```

## Files
| File | Purpose |
|---|---|
| `record_samples.py` | Record your voice against a list of sentences |
| `prepare_data.py` | Check clips, split into train and validation |
| `train_whisper.py` | Fine-tune a Whisper model |
| `evaluate_wer.py` | Compare word error rate of models |
| `transcribe.py` | Transcribe one audio file |
| `prompts.example.txt` | Example sentences to read aloud |
| `requirements.txt` | Python packages |

## Limits to mention if asked
- With a small amount of data the gain can be small, or it can get worse (overfitting). The WER on the held-out clips tells you.
- The base model was trained by OpenAI on a very large dataset. This only adapts it.
- A model fine-tuned this way runs on your computer, but connecting it to the web app would need extra work (a small
  server that loads the model). That has not been done.
