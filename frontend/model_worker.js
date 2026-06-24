// Web Worker for running ONNX Runtime Web via Transformers.js in a separate thread
import * as transformers from './transformers.min.js';

// Configure environment for remote downloading and Cache API storage
transformers.env.allowLocalModels = false;
transformers.env.allowRemoteModels = true;

let captionPipeline = null;

self.addEventListener("message", async (event) => {
    const { action, data } = event.data;
    
    if (action === "load") {
        if (captionPipeline) {
            self.postMessage({ action: "ready" });
            return;
        }
        
        try {
            self.postMessage({ action: "loading_started" });
            
            // Pipeline progress callback
            const progress_callback = (progress) => {
                // progress will receive file loading details
                if (progress.status === "progress") {
                    self.postMessage({
                        action: "progress",
                        data: {
                            file: progress.file,
                            loaded: progress.loaded,
                            total: progress.total,
                            percentage: progress.total > 0 ? (progress.loaded / progress.total) * 100 : 0
                        }
                    });
                } else if (progress.status === "ready") {
                    self.postMessage({
                        action: "file_ready",
                        data: { file: progress.file }
                    });
                }
            };
            
            // Instantiate image-to-text pipeline using the remote base model from Hugging Face
            captionPipeline = await transformers.pipeline(
                "image-to-text",
                "Xenova/vit-gpt2-image-captioning",
                { progress_callback }
            );
            
            self.postMessage({ action: "ready" });
        } catch (err) {
            console.error("Failed to load model inside worker:", err);
            self.postMessage({ action: "error", data: `Failed to load model: ${err.message}` });
        }
        
    } else if (action === "caption") {
        if (!captionPipeline) {
            self.postMessage({ action: "error", data: "Model not initialized. Please load it first." });
            return;
        }
        
        try {
            const result = await captionPipeline(data, {
                max_new_tokens: 40,
                num_beams: 4,
                repetition_penalty: 1.2,
                no_repeat_ngram_size: 2
            });
            
            if (result && result.length > 0) {
                self.postMessage({ action: "caption_result", data: result[0].generated_text });
            } else {
                self.postMessage({ action: "error", data: "No caption generated." });
            }
        } catch (err) {
            self.postMessage({ action: "error", data: `Inference failed: ${err.message}` });
        }
    }
});
