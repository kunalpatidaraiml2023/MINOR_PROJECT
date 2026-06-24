# IMAGE CAPTION GENERATOR - Serverless Mobile App

IMAGE CAPTION GENERATOR is a premium, **100% serverless, client-side Android application** (and web dashboard) that generates AI image captions fully offline on the user's phone.

It utilizes **WebAssembly ONNX Runtime** to run a quantized Vision-Language Transformer model directly in the app, and stores user profiles and caption histories locally using the phone's native **IndexedDB** database. No backend server, laptop host, or internet connection is required after the initial install!

---

## Key Features

1.  **On-Device AI Inference:** Runs a quantized `vit-gpt2-image-captioning` model (~240MB) directly on the phone's CPU/GPU via WebAssembly.
2.  **No Server/Laptop Required:** Works as a completely self-contained Android APK.
3.  **Local Mobile Database:** Registers users, secures password hashes, and logs history records (including thumbnails stored as Base64 strings) inside the phone's built-in **IndexedDB** database.
4.  **Forgot Password Recovery:** Secure offline password recovery using a **Security Question & Answer** challenge check.
5.  **Interactive Progress Bar:** Displays real-time download progress and percentage metrics during the one-time background caching of the AI weights.
6.  **Premium Glassmorphic UI:** A dark cyber-lux theme styled with floating panels, hover transitions, and customized mobile layouts.

---

## Directory Structure

```
Minor/
├── frontend/
│   ├── index.html         # Premium mobile-first dashboard & auth forms
│   ├── styles.css         # Glassmorphic responsive styling
│   ├── app.js             # Form actions & local IndexedDB handlers
│   └── model_worker.js    # Web Worker running the client-side ONNX model
├── capacitor.config.json  # Capacitor Android package mapper
└── package.json           # Native wrapper dependencies & configuration
```

---

## Running in the Browser (Local Testing)

Web Workers and WebAssembly cannot run directly via `file://` protocols in modern browsers due to sandboxing security restrictions. To test and run the app locally:

### 1. Launch a Local Static Server
Open a terminal in the project directory and run Python's built-in server:
```bash
python -m http.server 8000
```

### 2. Open the App
Open your browser and navigate to:
```
http://localhost:8000/frontend/
```

### 3. Caching and Offline Check
*   Click the **Sign Up** tab, fill out the form, and sign in.
*   Once signed in, the app will start downloading the quantized model weights (~240MB) in the background and show a progress bar.
*   **Once the loader finishes, turn off your Wi-Fi/Internet.**
*   Upload any image and click **Generate Caption**. The caption is generated fully offline directly inside your browser!

---

## Compiling the Android APK

IMAGE CAPTION GENERATOR uses **Capacitor** to bundle the HTML/CSS/JS assets into a native Android studio package.

### Step 1: Install Node.js
Ensure you have [Node.js](https://nodejs.org/) installed on your machine.

### Step 2: Install Capacitor Dependencies
Open your terminal in the project directory and run:
```bash
npm install
```

### Step 3: Initialize the Android Project
Run the following commands to initialize Capacitor and link it to the `frontend/` assets folder:
```bash
npx cap init "IMAGE CAPTION GENERATOR" com.auracaption.app --web-dir=frontend
npx cap add android
```

### Step 4: Sync Assets & Open in Android Studio
Copy the frontend files into the Android project wrapper:
```bash
npx cap sync android
npx cap open android
```
*This will automatically launch **Android Studio** and load the generated project.*

### Step 5: Export the APK File
In Android Studio:
1.  Wait for the Gradle sync to finish successfully.
2.  Go to the top menu and select: **`Build > Build Bundle(s) / APK(s) > Build APK(s)`**.
3.  Once compiled, Android Studio will show a popup in the bottom right corner. Click **Locate** to find your compiled `app-debug.apk` file.
4.  Share this `.apk` file with anyone! Once installed, they only need internet on their first open to cache the model, after which the app works 100% offline on their phone.
