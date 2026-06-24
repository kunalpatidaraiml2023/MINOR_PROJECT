import os
import torch
from torch.utils.data import Dataset
from PIL import Image
from transformers import (
    VisionEncoderDecoderModel,
    ViTImageProcessor,
    AutoTokenizer,
    Seq2SeqTrainer,
    Seq2SeqTrainingArguments,
    default_data_collator
)
from datasets import load_dataset

# Configuration
MODEL_NAME = "nlpconnect/vit-gpt2-image-captioning"
DATASET_NAME = "AnyModal/flickr30k" 
SPLIT_NAME = "train"  
OUTPUT_DIR = "./trained_flickr_model"
ONNX_OUTPUT_DIR = "./onnx_model"

def main():
    print(f"[*] Loading pretrained tokenizer and processor from: {MODEL_NAME}...")
    tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME)
    image_processor = ViTImageProcessor.from_pretrained(MODEL_NAME)
    
    # Configure GPT2 tokenizer special tokens
    tokenizer.pad_token = tokenizer.eos_token
    
    print(f"[*] Loading dataset: {DATASET_NAME} ({SPLIT_NAME} split)...")
    # Load dataset (Flickr30k dataset has image and caption fields)
    dataset = load_dataset(DATASET_NAME, split=SPLIT_NAME)
    
    # Choose 1/3 of Flickr30k images (e.g. ~9,666 images) for faster training
    num_images = len(dataset) // 3
    subset_indices = list(range(num_images))
    tiny_dataset = dataset.select(subset_indices)
    print(f"[+] Selected {len(tiny_dataset)} images (1/3 of total {len(dataset)} in {SPLIT_NAME} split) successfully.")

    # Image-to-Text preprocessing function
    def preprocess_function(examples):
        images = []
        for img in examples['image']:
            # Ensure image is RGB
            if img.mode != 'RGB':
                img = img.convert('RGB')
            images.append(img)
            
        # Process images
        pixel_values = image_processor(images=images, return_tensors="pt").pixel_values
        
        # Tokenize captions (AnyModal/flickr30k uses 'original_alt_text' or 'alt_text')
        caption_field = 'original_alt_text' if 'original_alt_text' in examples else 'alt_text'
        captions = []
        for c in examples[caption_field]:
            if isinstance(c, list) and len(c) > 0:
                captions.append(c[0] if c[0] else "image caption")
            elif isinstance(c, str):
                captions.append(c if c else "image caption")
            else:
                captions.append("image caption")
                
        targets = tokenizer(captions, padding="max_length", max_length=64, truncation=True)
        
        # Replace pad token ids with -100 so they are ignored by PyTorch loss calculation
        labels = [
            [(token if token != tokenizer.pad_token_id else -100) for token in label]
            for label in targets["input_ids"]
        ]
        
        return {
            "pixel_values": pixel_values,
            "labels": labels
        }

    print("[*] Preprocessing dataset...")
    # Map dataset features
    processed_dataset = tiny_dataset.map(
        preprocess_function, 
        batched=True, 
        remove_columns=dataset.column_names,
        desc="Preprocessing"
    )

    print(f"[*] Initializing model...")
    # Check if a previously completed model exists in OUTPUT_DIR to load from
    if os.path.exists(OUTPUT_DIR) and os.path.exists(os.path.join(OUTPUT_DIR, "config.json")):
        print(f"[+] Loading model from previously trained output directory: {OUTPUT_DIR}")
        model_load_path = OUTPUT_DIR
    else:
        print(f"[+] Loading base pretrained model: {MODEL_NAME}")
        model_load_path = MODEL_NAME

    model = VisionEncoderDecoderModel.from_pretrained(model_load_path)
    
    # Freeze GPT-2 self-attention and layernorm weights to preserve pre-trained grammar and structure.
    # Only train the encoder and the cross-attention layers that connect vision and language.
    for name, param in model.decoder.named_parameters():
        if "crossattention" not in name:
            param.requires_grad = False
            
    # Configure model config parameters
    model.config.decoder_start_token_id = tokenizer.bos_token_id
    model.config.pad_token_id = tokenizer.pad_token_id
    model.config.vocab_size = model.config.decoder.vocab_size

    # Define training arguments
    training_args = Seq2SeqTrainingArguments(
        output_dir=OUTPUT_DIR,
        per_device_train_batch_size=1,  # Reduced from 4 to 1 to fit inside 4GB VRAM and avoid memory paging
        gradient_accumulation_steps=8,  # Increased from 2 to 8 to keep effective batch size at 8
        learning_rate=5e-6,
        num_train_epochs=3, # Fine-tune for 3 epochs
        weight_decay=0.01,
        logging_steps=5,
        save_strategy="steps",         # Save checkpoints periodically to allow resuming
        save_steps=100,                # Save a checkpoint every 100 steps
        save_total_limit=2,            # Limit saved checkpoints to keep disk usage low
        fp16=torch.cuda.is_available(), # Use mixed precision if GPU is available
        predict_with_generate=True
    )

    # Check if there is a checkpoint to resume from
    resume_from_checkpoint = None
    if os.path.exists(OUTPUT_DIR):
        checkpoints = [
            os.path.join(OUTPUT_DIR, d) 
            for d in os.listdir(OUTPUT_DIR) 
            if d.startswith("checkpoint-") and os.path.isdir(os.path.join(OUTPUT_DIR, d))
        ]
        if checkpoints:
            # Sort by modification time to get the latest checkpoint
            checkpoints.sort(key=os.path.getmtime)
            resume_from_checkpoint = checkpoints[-1]
            print(f"[+] Found checkpoint to resume training from: {resume_from_checkpoint}")

    print("[*] Starting model training...")
    trainer = Seq2SeqTrainer(
        model=model,
        args=training_args,
        train_dataset=processed_dataset,
        tokenizer=tokenizer,
        data_collator=default_data_collator,
    )

    trainer.train(resume_from_checkpoint=resume_from_checkpoint)
    print("[+] Model training completed!")

    # Save the PyTorch model
    print(f"[*] Saving trained model to {OUTPUT_DIR}...")
    model.save_pretrained(OUTPUT_DIR)
    tokenizer.save_pretrained(OUTPUT_DIR)
    image_processor.save_pretrained(OUTPUT_DIR)
    print("[+] Model saved successfully!")

    # Export to ONNX format using Hugging Face Optimum CLI via Python module to bypass PATH issues
    print("\n[*] Exporting model to ONNX format...")
    print("Running the ONNX exporter:")
    export_command = f"python -m optimum.exporters.onnx --model {OUTPUT_DIR} --task image-to-text {ONNX_OUTPUT_DIR}"
    print(f"\n>>> {export_command}\n")
    
    os.system(export_command)
    print(f"[+] ONNX Export finished. Your model is located in: {ONNX_OUTPUT_DIR}")

if __name__ == "__main__":
    main()
