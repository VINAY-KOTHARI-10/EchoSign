"""Fine-tune a pre-trained Whisper model on your own clips.

    python train_whisper.py --train data/prepared/train.csv --val data/prepared/val.csv \
        --base openai/whisper-tiny.en --out models/whisper-tiny-ft --steps 500

Start small (tiny or base). The base model already knows speech; this adapts it to your clips.
"""
import argparse
from dataclasses import dataclass
from typing import Any, Dict, List

import evaluate
import torch
from datasets import Audio, Dataset
from transformers import (Seq2SeqTrainer, Seq2SeqTrainingArguments, WhisperForConditionalGeneration, WhisperProcessor)


def load_csv(path):
    import csv
    audio, text = [], []
    with open(path, newline='', encoding='utf-8') as f:
        for row in csv.DictReader(f):
            audio.append(row['audio'])
            text.append(row['text'])
    return Dataset.from_dict({'audio': audio, 'text': text}).cast_column('audio', Audio(sampling_rate=16000))


@dataclass
class Collator:
    processor: Any
    decoder_start_token_id: int

    def __call__(self, features: List[Dict[str, Any]]) -> Dict[str, torch.Tensor]:
        inputs = [{'input_features': f['input_features']} for f in features]
        batch = self.processor.feature_extractor.pad(inputs, return_tensors='pt')
        labels = [{'input_ids': f['labels']} for f in features]
        labels_batch = self.processor.tokenizer.pad(labels, return_tensors='pt')
        labels = labels_batch['input_ids'].masked_fill(labels_batch.attention_mask.ne(1), -100)
        if (labels[:, 0] == self.decoder_start_token_id).all().cpu().item():
            labels = labels[:, 1:]
        batch['labels'] = labels
        return batch


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--train', required=True)
    ap.add_argument('--val', required=True)
    ap.add_argument('--base', default='openai/whisper-tiny.en')
    ap.add_argument('--out', default='models/whisper-tiny-ft')
    ap.add_argument('--steps', type=int, default=500)
    ap.add_argument('--batch', type=int, default=8)
    ap.add_argument('--lr', type=float, default=1e-5)
    args = ap.parse_args()

    processor = WhisperProcessor.from_pretrained(args.base)
    model = WhisperForConditionalGeneration.from_pretrained(args.base)
    model.generation_config.forced_decoder_ids = None

    def prepare(example):
        audio = example['audio']
        example['input_features'] = processor.feature_extractor(audio['array'], sampling_rate=audio['sampling_rate']).input_features[0]
        example['labels'] = processor.tokenizer(example['text']).input_ids
        return example

    train = load_csv(args.train).map(prepare, remove_columns=['audio', 'text'])
    val = load_csv(args.val).map(prepare, remove_columns=['audio', 'text'])
    wer = evaluate.load('wer')

    def metrics(pred):
        pred_ids, label_ids = pred.predictions, pred.label_ids
        label_ids[label_ids == -100] = processor.tokenizer.pad_token_id
        pred_str = processor.tokenizer.batch_decode(pred_ids, skip_special_tokens=True)
        label_str = processor.tokenizer.batch_decode(label_ids, skip_special_tokens=True)
        return {'wer': 100 * wer.compute(predictions=pred_str, references=label_str)}

    cuda = torch.cuda.is_available()
    training_args = Seq2SeqTrainingArguments(
        output_dir=args.out,
        per_device_train_batch_size=args.batch,
        gradient_accumulation_steps=2,
        learning_rate=args.lr,
        warmup_steps=min(50, args.steps // 10),
        max_steps=args.steps,
        gradient_checkpointing=False,
        fp16=cuda,
        eval_strategy='steps',
        eval_steps=max(50, args.steps // 5),
        save_steps=max(50, args.steps // 5),
        logging_steps=25,
        per_device_eval_batch_size=args.batch,
        predict_with_generate=True,
        generation_max_length=225,
        report_to=[],
        load_best_model_at_end=True,
        metric_for_best_model='wer',
        greater_is_better=False,
        save_total_limit=2,
    )
    trainer = Seq2SeqTrainer(
        model=model, args=training_args, train_dataset=train, eval_dataset=val,
        data_collator=Collator(processor, model.config.decoder_start_token_id),
        compute_metrics=metrics, tokenizer=processor.feature_extractor,
    )
    print(f'Training on {"GPU" if cuda else "CPU (slow)"}: {len(train)} clips, validating on {len(val)}')
    trainer.train()
    trainer.save_model(args.out)
    processor.save_pretrained(args.out)
    print(f'Saved to {args.out}. Now run evaluate_wer.py to compare it with the base model.')


if __name__ == '__main__':
    main()
