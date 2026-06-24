// State Management
let currentUser = localStorage.getItem("username");
let selectedFileBase64 = null;
let modelWorker = null;
let db = null;
let isModelLoaded = false;
let useFallback = false;
let fallbackPipeline = null;
let transformersInstance = null;

// DOM Elements
const authView = document.getElementById("auth-view");
const workspaceView = document.getElementById("workspace-view");
const headerUserBadge = document.getElementById("header-user-badge");
const usernameDisplay = document.getElementById("username-display");
const logoutBtn = document.getElementById("logout-btn");

// Auth Tabs & Forms
const tabLogin = document.getElementById("tab-login");
const tabSignup = document.getElementById("tab-signup");
const loginForm = document.getElementById("login-form");
const signupForm = document.getElementById("signup-form");
const forgotForm = document.getElementById("forgot-form");
const loginError = document.getElementById("login-error");
const signupError = document.getElementById("signup-error");
const signupSuccess = document.getElementById("signup-success");

// Forgot Password Components
const linkForgot = document.getElementById("link-forgot-password");
const linkBackLogin = document.getElementById("link-back-login");
const btnVerifyUser = document.getElementById("btn-verify-user");
const forgotStep1 = document.getElementById("forgot-step-1");
const forgotStep2 = document.getElementById("forgot-step-2");
const displaySecurityQuestion = document.getElementById("display-security-question");
const forgotError = document.getElementById("forgot-error");
const forgotSuccess = document.getElementById("forgot-success");

// Workspace Components
const dropZone = document.getElementById("drop-zone");
const fileInput = document.getElementById("file-input");
const previewContainer = document.getElementById("preview-container");
const imagePreview = document.getElementById("image-preview");
const btnRemoveImage = document.getElementById("btn-remove-image");
const btnClearWorkspace = document.getElementById("btn-clear-workspace");
const btnGenerate = document.getElementById("btn-generate");
const generatorLoading = document.getElementById("generator-loading");
const resultContainer = document.getElementById("result-container");
const captionResult = document.getElementById("caption-result");
const btnCopy = document.getElementById("btn-copy");
const copyIcon = document.getElementById("copy-icon");
const checkIcon = document.getElementById("check-icon");

// Camera Elements
const btnCamera = document.getElementById("btn-camera");
const cameraInput = document.getElementById("camera-input");
const cameraOptionContainer = document.getElementById("camera-option-container");

// Model Progress Elements (Added dynamically or targets existing loaders)
const loaderText = generatorLoading.querySelector("p");

// History Components
const historyLoading = document.getElementById("history-loading");
const historyEmpty = document.getElementById("history-empty");
const historyList = document.getElementById("history-list");

/* ==========================================================================
   INDEXEDDB DATABASE WRAPPER
   ========================================================================== */
function openDatabase() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open("ImageCaptionGeneratorDB", 1);
        
        request.onupgradeneeded = (e) => {
            const database = e.target.result;
            
            // Create Users store
            if (!database.objectStoreNames.contains("users")) {
                database.createObjectStore("users", { keyPath: "username" });
            }
            
            // Create History store
            if (!database.objectStoreNames.contains("history")) {
                database.createObjectStore("history", { keyPath: "id", autoIncrement: true });
            }
        };
        
        request.onsuccess = (e) => {
            db = e.target.result;
            resolve(db);
        };
        
        request.onerror = (e) => {
            reject(new Error("Failed to open local IndexedDB database."));
        };
    });
}

// Lightweight Cryptographic SHA-256 Hashing for offline authentication
async function hashString(str) {
    const encoder = new TextEncoder();
    const data = encoder.encode(str.trim().toLowerCase());
    const hashBuffer = await crypto.subtle.digest("SHA-256", data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, "0")).join("");
}

// DB Operations
function dbAddUser(username, password, question, answer) {
    return new Promise(async (resolve, reject) => {
        const passwordHash = await hashString(password);
        const answerHash = await hashString(answer);
        
        const transaction = db.transaction(["users"], "readwrite");
        const store = transaction.objectStore(transaction.objectStoreNames[0] || "users");
        
        const userRecord = {
            username: username.trim().toLowerCase(),
            passwordHash,
            securityQuestion: question,
            answerHash
        };
        
        const request = store.add(userRecord);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(new Error("Username already exists."));
    });
}

function dbVerifyUser(username, password) {
    return new Promise(async (resolve, reject) => {
        const passwordHash = await hashString(password);
        const transaction = db.transaction(["users"], "readonly");
        const store = transaction.objectStore("users");
        
        const request = store.get(username.trim().toLowerCase());
        request.onsuccess = (e) => {
            const user = e.target.result;
            if (user && user.passwordHash === passwordHash) {
                resolve(user);
            } else {
                reject(new Error("Incorrect username or password."));
            }
        };
        request.onerror = () => reject(new Error("Database fetch error."));
    });
}

function dbGetUserQuestion(username) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(["users"], "readonly");
        const store = transaction.objectStore("users");
        
        const request = store.get(username.trim().toLowerCase());
        request.onsuccess = (e) => {
            const user = e.target.result;
            if (user) {
                resolve(user.securityQuestion);
            } else {
                reject(new Error("Username not found."));
            }
        };
        request.onerror = () => reject(new Error("Database fetch error."));
    });
}

function dbResetPassword(username, answer, newPassword) {
    return new Promise(async (resolve, reject) => {
        const answerHash = await hashString(answer);
        const newPasswordHash = await hashString(newPassword);
        
        const transaction = db.transaction(["users"], "readwrite");
        const store = transaction.objectStore("users");
        const nameKey = username.trim().toLowerCase();
        
        const getRequest = store.get(nameKey);
        getRequest.onsuccess = (e) => {
            const user = e.target.result;
            if (!user) {
                reject(new Error("Username not found."));
                return;
            }
            
            if (user.answerHash !== answerHash) {
                reject(new Error("Incorrect security answer."));
                return;
            }
            
            user.passwordHash = newPasswordHash;
            const updateRequest = store.put(user);
            updateRequest.onsuccess = () => resolve();
            updateRequest.onerror = () => reject(new Error("Failed to save new password."));
        };
        getRequest.onerror = () => reject(new Error("Database fetch error."));
    });
}

function dbAddHistory(username, imageBase64, caption) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(["history"], "readwrite");
        const store = transaction.objectStore("history");
        
        const historyRecord = {
            username: username.trim().toLowerCase(),
            imageBase64,
            caption,
            createdAt: new Date().toISOString()
        };
        
        const request = store.add(historyRecord);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(new Error("Failed to write history record."));
    });
}

function dbGetHistory(username) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(["history"], "readonly");
        const store = transaction.objectStore("history");
        const records = [];
        
        const request = store.openCursor();
        request.onsuccess = (e) => {
            const cursor = e.target.result;
            if (cursor) {
                if (cursor.value.username === username.trim().toLowerCase()) {
                    records.push(cursor.value);
                }
                cursor.continue();
            } else {
                // Sort by date descending
                records.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
                resolve(records);
            }
        };
        request.onerror = () => reject(new Error("Failed to read history logs."));
    });
}

function dbDeleteHistory(id) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(["history"], "readwrite");
        const store = transaction.objectStore("history");
        
        const request = store.delete(id);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(new Error("Failed to delete history item."));
    });
}

/* ==========================================================================
   INITIALIZATION & NAVIGATION
   ========================================================================== */
async function init() {
    // Clear old cache once for the new local model configuration update
    const CACHE_VERSION = "v5_base";
    if (localStorage.getItem("app_cache_version") !== CACHE_VERSION) {
        if ('caches' in window) {
            try {
                await caches.delete('transformers-cache');
                localStorage.setItem("app_cache_version", CACHE_VERSION);
                console.log("Cleared old cache for update: " + CACHE_VERSION);
            } catch (e) {
                console.warn("Failed to clear cache:", e);
            }
        } else {
            localStorage.setItem("app_cache_version", CACHE_VERSION);
        }
    }

    try {
        await openDatabase();
        if (currentUser) {
            showWorkspace();
        } else {
            showAuth();
        }
    } catch (err) {
        alert(err.message);
    }
}

function showAuth() {
    currentUser = null;
    localStorage.removeItem("username");
    
    workspaceView.classList.remove("active");
    headerUserBadge.classList.add("hidden");
    authView.classList.add("active");
}

function showWorkspace() {
    authView.classList.remove("active");
    usernameDisplay.textContent = currentUser;
    headerUserBadge.classList.remove("hidden");
    workspaceView.classList.add("active");
    
    resetWorkspace();
    loadHistory();
    initializeModelWorker();
}

// Tab Toggling
tabLogin.addEventListener("click", () => {
    tabLogin.classList.add("active");
    tabSignup.classList.remove("active");
    loginForm.classList.add("active");
    signupForm.classList.remove("active");
    forgotForm.classList.remove("active");
    signupError.classList.add("hidden");
    signupSuccess.classList.add("hidden");
    loginError.classList.add("hidden");
});

tabSignup.addEventListener("click", () => {
    tabSignup.classList.add("active");
    tabLogin.classList.remove("active");
    signupForm.classList.add("active");
    loginForm.classList.remove("active");
    forgotForm.classList.remove("active");
    loginError.classList.add("hidden");
    signupError.classList.add("hidden");
});

// Forgot Password navigation
linkForgot.addEventListener("click", (e) => {
    e.preventDefault();
    loginForm.classList.remove("active");
    signupForm.classList.remove("active");
    forgotForm.classList.add("active");
    
    tabLogin.classList.remove("active");
    tabSignup.classList.remove("active");
    
    forgotForm.reset();
    forgotStep1.classList.remove("hidden");
    forgotStep2.classList.add("hidden");
    forgotError.classList.add("hidden");
    forgotSuccess.classList.add("hidden");
});

linkBackLogin.addEventListener("click", (e) => {
    e.preventDefault();
    tabLogin.click();
});

// Logout action
logoutBtn.addEventListener("click", showAuth);

/* ==========================================================================
   AUTHENTICATION EVENT HANDLERS
   ========================================================================== */
signupForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    signupError.classList.add("hidden");
    signupSuccess.classList.add("hidden");
    
    const usernameInput = document.getElementById("signup-username").value.trim();
    const password = document.getElementById("signup-password").value;
    const confirmPassword = document.getElementById("signup-password-confirm").value;
    const question = document.getElementById("signup-question").value;
    const answer = document.getElementById("signup-answer").value.trim();
    
    if (password.length < 6) {
        showError(signupError, "Password must be at least 6 characters long.");
        return;
    }
    
    if (password !== confirmPassword) {
        showError(signupError, "Passwords do not match.");
        return;
    }
    
    if (!question) {
        showError(signupError, "Please select a security question.");
        return;
    }
    
    if (!answer) {
        showError(signupError, "Please provide a security answer.");
        return;
    }
    
    try {
        await dbAddUser(usernameInput, password, question, answer);
        signupSuccess.classList.remove("hidden");
        signupForm.reset();
        
        setTimeout(() => {
            tabLogin.click();
            document.getElementById("login-username").value = usernameInput;
        }, 1500);
        
    } catch (err) {
        showError(signupError, err.message);
    }
});

loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    loginError.classList.add("hidden");
    
    const usernameInput = document.getElementById("login-username").value.trim();
    const passwordInput = document.getElementById("login-password").value;
    
    try {
        await dbVerifyUser(usernameInput, passwordInput);
        currentUser = usernameInput;
        localStorage.setItem("username", currentUser);
        
        loginForm.reset();
        showWorkspace();
    } catch (err) {
        showError(loginError, err.message);
    }
});

btnVerifyUser.addEventListener("click", async () => {
    forgotError.classList.add("hidden");
    const userVal = document.getElementById("forgot-username").value.trim();
    
    if (!userVal) {
        showError(forgotError, "Please enter your username.");
        return;
    }
    
    try {
        const question = await dbGetUserQuestion(userVal);
        displaySecurityQuestion.textContent = question;
        forgotStep1.classList.add("hidden");
        forgotStep2.classList.remove("hidden");
    } catch (err) {
        showError(forgotError, err.message);
    }
});

forgotForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    forgotError.classList.add("hidden");
    forgotSuccess.classList.add("hidden");
    
    const userVal = document.getElementById("forgot-username").value.trim();
    const answerVal = document.getElementById("forgot-answer").value.trim();
    const newPwdVal = document.getElementById("forgot-new-password").value;
    
    if (newPwdVal.length < 6) {
        showError(forgotError, "Password must be at least 6 characters long.");
        return;
    }
    
    try {
        await dbResetPassword(userVal, answerVal, newPwdVal);
        forgotSuccess.classList.remove("hidden");
        forgotForm.reset();
        
        setTimeout(() => {
            tabLogin.click();
            document.getElementById("login-username").value = userVal;
        }, 1500);
    } catch (err) {
        showError(forgotError, err.message);
    }
});

function showError(element, message) {
    element.textContent = message;
    element.classList.remove("hidden");
}

/* ==========================================================================
   Transformers.js WEB WORKER CLIENT
   ========================================================================== */
function initializeModelWorker() {
    if (modelWorker) return;
    
    // Create status progress bar UI dynamically inside the loader
    generatorLoading.classList.remove("hidden");
    loaderText.textContent = "Initializing Web Worker thread...";
    
    try {
        modelWorker = new Worker("model_worker.js", { type: "module" });
        
        modelWorker.onmessage = (event) => {
            const { action, data } = event.data;
            
            if (action === "loading_started") {
                loaderText.innerHTML = "Downloading quantized AI model weights...<br><span class='small-text' style='font-size: 11px; opacity: 0.7;'>This happens ONLY ONCE and downloads ~240MB. Future runs are 100% offline.</span>";
            } 
            else if (action === "progress") {
                // Show download progress metrics
                const loadedMB = (data.loaded / (1024 * 1024)).toFixed(1);
                const totalMB = (data.total / (1024 * 1024)).toFixed(1);
                const percent = data.percentage.toFixed(1);
                
                loaderText.innerHTML = `Downloading model weights...<br><span style='font-size: 13px; color: var(--accent-secondary);'>${loadedMB}MB / ${totalMB}MB (${percent}%)</span>`;
            } 
            else if (action === "file_ready") {
                // Notification for each loaded sub-file
                console.log(`ONNX model file loaded: ${data.file}`);
            } 
            else if (action === "ready") {
                isModelLoaded = true;
                generatorLoading.classList.add("hidden");
                loaderText.textContent = "Running offline transformer model..."; // Reset text
                console.log("ONNX WebAssembly Model is loaded and ready.");
                
                // If an image was already selected while loading, enable the generate button
                if (selectedFileBase64) {
                    btnGenerate.disabled = false;
                }
            } 
            else if (action === "caption_result") {
                captionResult.textContent = data;
                resultContainer.classList.remove("hidden");
                
                // Write into IndexedDB history
                dbAddHistory(currentUser, selectedFileBase64, data)
                    .then(() => loadHistory())
                    .catch(err => console.error(err));
                    
                generatorLoading.classList.add("hidden");
                btnGenerate.disabled = false;
            } 
            else if (action === "error") {
                alert(`Error: ${data}`);
                generatorLoading.classList.add("hidden");
                btnGenerate.disabled = false;
            }
        };
        
        modelWorker.onerror = (errEvent) => {
            console.warn("Worker failed to load. Attempting main-thread fallback...", errEvent);
            modelWorker.terminate();
            modelWorker = null;
            setupFallback();
        };
        
        // Command worker to download/cache the model
        modelWorker.postMessage({ action: "load" });
        
    } catch (err) {
        console.warn("Worker instantiation failed. Attempting main-thread fallback...", err);
        setupFallback();
    }
}

async function setupFallback() {
    useFallback = true;
    loaderText.innerHTML = "Web Worker failed. Switching to main-thread fallback...<br>Loading transformers library...";
    
    try {
        // Load transformers.min.js dynamically using ES module import
        if (!transformersInstance) {
            transformersInstance = await import('./transformers.min.js');
        }
        
        loaderText.innerHTML = "Downloading quantized AI model weights...<br><span class='small-text' style='font-size: 11px; opacity: 0.7;'>This happens ONLY ONCE and downloads ~240MB. Future runs are 100% offline.</span>";
        
        transformersInstance.env.allowLocalModels = false;
        transformersInstance.env.allowRemoteModels = true;
        
        const progress_callback = (progress) => {
            if (progress.status === "progress") {
                const loadedMB = (progress.loaded / (1024 * 1024)).toFixed(1);
                const totalMB = (progress.total / (1024 * 1024)).toFixed(1);
                const percent = progress.total > 0 ? (progress.loaded / progress.total * 100).toFixed(1) : 0;
                loaderText.innerHTML = `Downloading model weights...<br><span style='font-size: 13px; color: var(--accent-secondary);'>${loadedMB}MB / ${totalMB}MB (${percent}%)</span>`;
            }
        };
        
        fallbackPipeline = await transformersInstance.pipeline(
            "image-to-text",
            "Xenova/vit-gpt2-image-captioning",
            { progress_callback }
        );
        
        isModelLoaded = true;
        generatorLoading.classList.add("hidden");
        console.log("Fallback pipeline initialized on main thread.");
        if (selectedFileBase64) {
            btnGenerate.disabled = false;
        }
    } catch (err) {
        console.error("Fallback initialization failed:", err);
        loaderText.innerHTML = `<span class='text-danger' style='color: #ef4444;'>Initialization Failed: ${err.message || "Could not load library or model."}</span>`;
    }
}

/* ==========================================================================
   WORKSPACE / CAPTION GENERATOR FLOW
   ========================================================================== */
function resetWorkspace() {
    selectedFileBase64 = null;
    fileInput.value = "";
    cameraInput.value = "";
    previewContainer.classList.add("hidden");
    imagePreview.src = "";
    dropZone.querySelector(".drop-zone-prompt").classList.remove("hidden");
    cameraOptionContainer.classList.remove("hidden");
    dropZone.classList.remove("has-image");
    btnGenerate.disabled = true;
    resultContainer.classList.add("hidden");
    captionResult.textContent = "";
    if (btnClearWorkspace) {
        btnClearWorkspace.classList.add("hidden");
    }
    if (isModelLoaded) {
        generatorLoading.classList.add("hidden");
    }
}

// Drag & Drop bindings
dropZone.addEventListener("click", (e) => {
    if (selectedFileBase64) return;
    fileInput.click();
});

dropZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropZone.classList.add("dragover");
});

["dragleave", "dragend"].forEach(type => {
    dropZone.addEventListener(type, () => {
        dropZone.classList.remove("dragover");
    });
});

dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropZone.classList.remove("dragover");
    
    if (e.dataTransfer.files.length) {
        handleFileSelect(e.dataTransfer.files[0]);
    }
});

fileInput.addEventListener("change", (e) => {
    if (fileInput.files.length) {
        handleFileSelect(fileInput.files[0]);
    }
});

// Camera Event Listeners
btnCamera.addEventListener("click", async () => {
    // Check if running in Capacitor native environment with Camera plugin available
    if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Camera) {
        try {
            const Camera = window.Capacitor.Plugins.Camera;
            const photo = await Camera.getPhoto({
                quality: 90,
                allowEditing: false,
                resultType: 'base64', // Retrieve image as base64 directly
                source: 'CAMERA' // Request device camera app directly
            });
            
            if (photo && photo.base64String) {
                const format = photo.format || 'jpeg';
                selectedFileBase64 = `data:image/${format};base64,${photo.base64String}`;
                imagePreview.src = selectedFileBase64;
                dropZone.querySelector(".drop-zone-prompt").classList.add("hidden");
                cameraOptionContainer.classList.add("hidden");
                previewContainer.classList.remove("hidden");
                dropZone.classList.add("has-image");
                if (btnClearWorkspace) {
                    btnClearWorkspace.classList.remove("hidden");
                }
                
                if (isModelLoaded) {
                    btnGenerate.disabled = false;
                }
            }
        } catch (err) {
            console.error("Capacitor Camera API failed:", err);
            // Do not prompt file picker if user simply cancelled the camera session
            if (err.message && err.message.toLowerCase().includes("cancel")) {
                return;
            }
            cameraInput.click();
        }
    } else {
        cameraInput.click();
    }
});

cameraInput.addEventListener("change", (e) => {
    if (cameraInput.files.length) {
        handleFileSelect(cameraInput.files[0]);
    }
});

function handleFileSelect(file) {
    const validTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!validTypes.includes(file.type)) {
        alert("Please select a valid image (JPEG, PNG or WEBP).");
        return;
    }
    
    if (file.size > 10 * 1024 * 1024) { // 10MB limit
        alert("File size exceeds 10MB limit.");
        return;
    }
    
    // Read image as Base64 Data URL
    const reader = new FileReader();
    reader.onload = (e) => {
        selectedFileBase64 = e.target.result;
        imagePreview.src = selectedFileBase64;
        dropZone.querySelector(".drop-zone-prompt").classList.add("hidden");
        cameraOptionContainer.classList.add("hidden");
        previewContainer.classList.remove("hidden");
        dropZone.classList.add("has-image");
        if (btnClearWorkspace) {
            btnClearWorkspace.classList.remove("hidden");
        }
        
        // Only enable generate button if the model is ready
        if (isModelLoaded) {
            btnGenerate.disabled = false;
        }
        resultContainer.classList.add("hidden");
    };
    reader.readAsDataURL(file);
}

btnRemoveImage.addEventListener("click", (e) => {
    e.stopPropagation(); // Avoid triggering dropZone click
    resetWorkspace();
});

if (btnClearWorkspace) {
    btnClearWorkspace.addEventListener("click", (e) => {
        e.stopPropagation(); // Avoid triggering dropZone click
        resetWorkspace();
    });
}

btnGenerate.addEventListener("click", async () => {
    if (!selectedFileBase64 || !isModelLoaded) return;
    
    btnGenerate.disabled = true;
    generatorLoading.classList.remove("hidden");
    loaderText.textContent = "Running offline transformer model...";
    resultContainer.classList.add("hidden");
    if (useFallback && fallbackPipeline) {
        try {
            const result = await fallbackPipeline(selectedFileBase64, {
                max_new_tokens: 40,
                num_beams: 4,
                repetition_penalty: 1.2,
                no_repeat_ngram_size: 2
            });
            if (result && result.length > 0) {
                const text = result[0].generated_text;
                captionResult.textContent = text;
                resultContainer.classList.remove("hidden");
                
                // Write into IndexedDB history
                dbAddHistory(currentUser, selectedFileBase64, text)
                    .then(() => loadHistory())
                    .catch(err => console.error(err));
            } else {
                alert("Error: No caption generated.");
            }
        } catch (err) {
            alert(`Inference failed: ${err.message}`);
        } finally {
            generatorLoading.classList.add("hidden");
            btnGenerate.disabled = false;
        }
    } else if (modelWorker) {
        // Command worker to run inference on the Base64 image
        modelWorker.postMessage({
            action: "caption",
            data: selectedFileBase64
        });
    }
});

// Copy button
btnCopy.addEventListener("click", () => {
    const textToCopy = captionResult.textContent;
    if (!textToCopy) return;
    
    navigator.clipboard.writeText(textToCopy).then(() => {
        copyIcon.classList.add("hidden");
        checkIcon.classList.remove("hidden");
        
        setTimeout(() => {
            checkIcon.classList.add("hidden");
            copyIcon.classList.remove("hidden");
        }, 1800);
    });
});

/* ==========================================================================
   HISTORY LOG EXPLORATION
   ========================================================================== */
async function loadHistory() {
    historyLoading.classList.remove("hidden");
    historyEmpty.classList.add("hidden");
    historyList.classList.add("hidden");
    historyList.innerHTML = "";
    
    try {
        const records = await dbGetHistory(currentUser);
        
        if (records.length === 0) {
            historyEmpty.classList.remove("hidden");
        } else {
            records.forEach(item => {
                const card = createHistoryCard(item);
                historyList.appendChild(card);
            });
            historyList.classList.remove("hidden");
        }
    } catch (err) {
        console.error(err);
    } finally {
        historyLoading.classList.add("hidden");
    }
}

function createHistoryCard(item) {
    const card = document.createElement("div");
    card.className = "history-card";
    
    const date = new Date(item.createdAt);
    const dateStr = date.toLocaleDateString(undefined, { 
        month: "short", 
        day: "numeric", 
        year: "numeric" 
    }) + " at " + date.toLocaleTimeString(undefined, { 
        hour: "2-digit", 
        minute: "2-digit" 
    });
    
    // Display stored Base64 image directly in card
    card.innerHTML = `
        <div class="history-img-wrapper">
            <img src="${item.imageBase64}" alt="Historical image">
        </div>
        <div class="history-details">
            <div class="history-caption">${item.caption}</div>
            <div class="history-meta">${dateStr}</div>
        </div>
        <button class="btn-delete-history" title="Delete record">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>
        </button>
    `;
    
    const deleteBtn = card.querySelector(".btn-delete-history");
    deleteBtn.addEventListener("click", async () => {
        if (!confirm("Are you sure you want to delete this caption from your history?")) {
            return;
        }
        
        try {
            await dbDeleteHistory(item.id);
            // Smooth card removal animation
            card.style.opacity = "0";
            card.style.transform = "translateX(30px)";
            setTimeout(() => {
                loadHistory();
            }, 300);
        } catch (err) {
            alert(err.message);
        }
    });
    
    return card;
}

// Bootstrapper
document.addEventListener("DOMContentLoaded", init);
