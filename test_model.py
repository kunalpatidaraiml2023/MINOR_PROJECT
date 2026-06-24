import os
import torch
from PIL import Image
from transformers import VisionEncoderDecoderModel, ViTImageProcessor, AutoTokenizer

def main():
    model_path = "./trained_flickr_model"
    image_path = "test.jpg"
    
    if not os.path.exists(model_path):
        print(f"[-] Error: Trained model folder not found at: {model_path}")
        return
        
    if not os.path.exists(image_path):
        print(f"[-] Error: Test image not found at: {image_path}")
        return

    print(f"[*] Loading locally trained model from: {model_path}...")
    model = VisionEncoderDecoderModel.from_pretrained(model_path)
    feature_extractor = ViTImageProcessor.from_pretrained(model_path)
    tokenizer = AutoTokenizer.from_pretrained(model_path)

    # Set device to GPU if available
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model.to(device)
    print(f"[+] Loaded on device: {device.type.upper()}")

    # Load and process image
    print(f"[*] Loading image: {image_path}...")
    image = Image.open(image_path)
    if image.mode != "RGB":
        image = image.convert("RGB")

    # Extract pixel values
    pixel_values = feature_extractor(images=image, return_tensors="pt").pixel_values.to(device)

    # Generate prediction using optimal hyperparameters (beam search)
    print("[*] Generating caption...")
    with torch.no_grad():
        output_ids = model.generate(
            pixel_values,
            max_length=40,
            num_beams=4,
            repetition_penalty=1.2,
            no_repeat_ngram_size=2
        )

    # Decode and print the predicted caption
    caption = tokenizer.decode(output_ids[0], skip_special_tokens=True).strip()
    
    print("\n" + "="*50)
    print(f"GENERATED CAPTION: {caption}")
    print("="*50 + "\n")

if __name__ == "__main__":
    main()
