const { pipeline, env } = require('@xenova/transformers');
const path = require('path');

// Configure transformers.js to always download/cache in the local environment
env.allowLocalModels = false;

async function runDemo() {
    console.log("=================================================");
    console.log("       IMAGE CAPTION GENERATOR WebAssembly Model Demo Run    ");
    console.log("=================================================");
    console.log("Loading vit-gpt2-image-captioning quantized model...");
    
    const startTime = Date.now();
    try {
        const captioner = await pipeline(
            'image-to-text',
            'Xenova/vit-gpt2-image-captioning'
        );
        console.log(`Model loaded successfully in ${((Date.now() - startTime) / 1000).toFixed(1)}s!`);
        
        const imgPath = path.join(__dirname, 'test.jpg');
        console.log(`Running inference on test image: ${imgPath}...`);
        
        const inferenceStart = Date.now();
        const result = await captioner(imgPath);
        const inferenceDuration = ((Date.now() - inferenceStart) / 1000).toFixed(1);
        
        console.log("\n" + "="*50);
        console.log(`Generated Caption: "${result[0].generated_text}"`);
        console.log(`Inference Time: ${inferenceDuration} seconds`);
        console.log("="*50);
        
    } catch (err) {
        console.error("Error running JS model:", err);
    }
}

runDemo();
