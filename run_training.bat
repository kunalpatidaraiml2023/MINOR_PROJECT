@echo off
set HF_HUB_DISABLE_SYMLINKS_WARNING=1

echo ===================================================
echo Setting up Python Environment for GPU Training...
echo ===================================================

echo [*] Installing GPU-enabled PyTorch (CUDA 12.4, version 2.6.0+)...
pip3 install "torch>=2.6.0" "torchvision>=0.21.0" --upgrade --index-url https://download.pytorch.org/whl/cu124

echo [*] Installing Hugging Face datasets, transformers, and optimum...
pip install transformers datasets accelerate optimum[onnxruntime] pillow

echo ===================================================
echo Verifying GPU connection...
echo ===================================================
python -c "import torch; print('CUDA GPU Available:', torch.cuda.is_available()); print('Device Name:', torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'None')"

echo ===================================================
echo Starting training on 1/3 of Flickr30k for 3 epochs (9,666 images)...
echo ===================================================
python train_tiny_coco.py

pause
