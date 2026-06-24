import os
import json
import shutil
import onnx

def main():
    quantized_dir = "./onnx_base_quantized"
    target_dir = "./frontend/models/image_captioning"
    
    if not os.path.exists(quantized_dir):
        print(f"[-] Error: Quantized directory {quantized_dir} does not exist yet.")
        return
        
    print("[*] Creating target directory if not exists...")
    os.makedirs(target_dir, exist_ok=True)
    
    # 1. Downgrade IR version of decoder_model_merged_quantized.onnx from 9 to 8
    merged_decoder_path = os.path.join(quantized_dir, "decoder_model_merged_quantized.onnx")
    if os.path.exists(merged_decoder_path):
        print(f"[*] Downgrading IR version of {merged_decoder_path} from 9 to 8...")
        model = onnx.load(merged_decoder_path)
        model.ir_version = 8
        onnx.save(model, merged_decoder_path)
        print("[+] Downgraded IR version successfully.")
    else:
        print(f"[-] Warning: {merged_decoder_path} not found.")

    # 2. Fix tokenizer.json BPE merges format from lists to space-separated strings
    tokenizer_path = os.path.join(quantized_dir, "tokenizer.json")
    if os.path.exists(tokenizer_path):
        print(f"[*] Modifying tokenizer merges format in {tokenizer_path}...")
        with open(tokenizer_path, "r", encoding="utf-8") as f:
            tok_data = json.load(f)
            
        if "model" in tok_data and "merges" in tok_data["model"]:
            merges = tok_data["model"]["merges"]
            new_merges = []
            modified = False
            for item in merges:
                if isinstance(item, list):
                    new_merges.append(" ".join(item))
                    modified = True
                else:
                    new_merges.append(item)
            if modified:
                tok_data["model"]["merges"] = new_merges
                with open(tokenizer_path, "w", encoding="utf-8") as f:
                    json.dump(tok_data, f, indent=2, ensure_ascii=False)
                print("[+] Formatted tokenizer merges successfully.")
            else:
                print("[*] Tokenizer merges are already in correct format.")
    else:
        print(f"[-] Warning: {tokenizer_path} not found.")

    # 3. Copy files to frontend/models/image_captioning/
    files_to_copy = [
        "config.json",
        "generation_config.json",
        "preprocessor_config.json",
        "special_tokens_map.json",
        "tokenizer.json",
        "tokenizer_config.json",
        "vocab.json",
        "merges.txt",
        "encoder_model_quantized.onnx",
        "decoder_model_quantized.onnx",
        "decoder_with_past_model_quantized.onnx",
        "decoder_model_merged_quantized.onnx"
    ]
    
    print(f"[*] Copying model files to {target_dir}...")
    for filename in files_to_copy:
        src_path = os.path.join(quantized_dir, filename)
        # If not in quantized_dir, try in original onnx_base dir (e.g. config/tokenizer config might not change in quantization)
        if not os.path.exists(src_path):
            src_path = os.path.join("./onnx_base", filename)
            
        if os.path.exists(src_path):
            dest_path = os.path.join(target_dir, filename)
            shutil.copy2(src_path, dest_path)
            print(f"  [+] Copied: {filename}")
        else:
            print(f"  [-] Warning: File {filename} not found in source directories.")

    print("\n[+] Base model preparation and copy finished successfully!")

if __name__ == "__main__":
    main()
