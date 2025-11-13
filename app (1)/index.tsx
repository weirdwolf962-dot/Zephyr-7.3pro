
import { GoogleGenAI } from "@google/genai";

// --- DOM Elements ---
const loader = document.getElementById('loader') as HTMLElement;
const app = document.getElementById('app') as HTMLElement;
const chatContainer = document.getElementById('chat-container') as HTMLElement;
const header = chatContainer.querySelector('header') as HTMLElement;
const initialView = document.getElementById('initial-view') as HTMLElement;
const themeToggle = document.getElementById('theme-toggle') as HTMLButtonElement;
const chatHistory = document.getElementById('chat-history') as HTMLElement;
const chatForm = document.getElementById('chat-form') as HTMLFormElement;
const messageInput = document.getElementById('message-input') as HTMLTextAreaElement;
const micBtn = document.getElementById('mic-btn') as HTMLButtonElement;
const sendBtn = document.getElementById('send-btn') as HTMLButtonElement;
const suggestionsContainer = document.getElementById('suggestions') as HTMLElement;
const uploadBtn = document.getElementById('upload-btn') as HTMLButtonElement;
const imageUploadInput = document.getElementById('image-upload') as HTMLInputElement;
const imagePreviewContainer = document.getElementById('image-preview-container') as HTMLElement;
const previewImage = document.getElementById('preview-image') as HTMLImageElement;
const removeImageBtn = document.getElementById('remove-image-btn') as HTMLButtonElement;

// Image Generation Modal Elements
const imageGenModal = document.getElementById('image-gen-modal') as HTMLElement;
const imageGenForm = document.getElementById('image-gen-form') as HTMLFormElement;
const imageGenPrompt = document.getElementById('image-gen-prompt') as HTMLTextAreaElement;
const imageGenAspectRatio = document.getElementById('image-gen-aspect-ratio') as HTMLSelectElement;
const imageGenCount = document.getElementById('image-gen-count') as HTMLInputElement;
const imageGenCloseBtn = document.getElementById('image-gen-close-btn') as HTMLButtonElement;
const imageGenQuality = document.getElementById('image-gen-quality') as HTMLSelectElement;
const imageGenSize = document.getElementById('image-gen-size') as HTMLSelectElement;


// --- API & State ---
const API_KEY = process.env.API_KEY;
if (!API_KEY) {
  addMessageToHistory('zephyr', 'API_KEY is not configured. Please set it up to use the application.');
  throw new Error("API Key not found");
}
const ai = new GoogleGenAI({ apiKey: API_KEY });

const MODAL_OPENED = Symbol("MODAL_OPENED");
let isChatStarted = false;
let attachedImage: { data: string; mimeType: string; file: File } | null = null;


const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
let recognition: any | null = null;
if (SpeechRecognition) {
    recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
}

// --- Functions ---

/**
 * Hides the initial welcome view and starts the chat session.
 */
function startChatSession() {
    if (isChatStarted) return;
    isChatStarted = true;
    initialView.classList.add('hidden');
    header.classList.remove('hidden');
    addMessageToHistory('zephyr', "✨ Hello! I am Zephyr, an AI assistant from the Quantum Coders. How can I assist you today?");
}

/**
 * Appends a message to the chat history and scrolls down.
 */
function addMessageToHistory(sender: 'user' | 'zephyr', text: string, isLoading: boolean = false) {
    const messageElement = document.createElement('div');
    messageElement.classList.add('message', sender);
    if (isLoading) {
        messageElement.classList.add('loading');
        messageElement.innerHTML = `Zephyr is thinking...`;
        messageElement.id = 'loading-indicator';
    } else {
        messageElement.innerHTML = text;
    }
    chatHistory.appendChild(messageElement);
    chatHistory.scrollTop = chatHistory.scrollHeight;
}

/**
 * Handles the main form submission to send a message.
 */
async function handleSendMessage(e?: Event) {
    if(e) e.preventDefault();
    
    const prompt = messageInput.value.trim();
    if (!prompt && !attachedImage) return;

    startChatSession();
    
    let userMessageHTML = '';
    if (attachedImage) {
        userMessageHTML += `<img src="${URL.createObjectURL(attachedImage.file)}" alt="User upload" class="user-image-attachment">`;
    }
    userMessageHTML += prompt;
    addMessageToHistory('user', userMessageHTML);
    
    const imageToSend = attachedImage;
    
    messageInput.value = '';
    messageInput.style.height = 'auto';
    clearImagePreview();
    sendBtn.disabled = true;
    micBtn.disabled = true;
    uploadBtn.disabled = true;
    
    addMessageToHistory('zephyr', '', true);

    try {
        const response = await getZephyrResponse(prompt, imageToSend);
        
        if (response === MODAL_OPENED) {
            return; // Modal is open, it will handle the rest.
        }

        const loadingIndicator = document.getElementById('loading-indicator');
        if (loadingIndicator) loadingIndicator.remove();
        addMessageToHistory('zephyr', response);

    } catch (error) {
        console.error("Error getting response from Zephyr:", error);
        const loadingIndicator = document.getElementById('loading-indicator');
        if (loadingIndicator) loadingIndicator.remove();
        addMessageToHistory('zephyr', "Sorry, I encountered an error. Please try again.");
    } finally {
        sendBtn.disabled = messageInput.value.trim().length === 0;
        micBtn.disabled = false;
        uploadBtn.disabled = false;
    }
}

/**
 * Processes the user's prompt and returns a response from Zephyr.
 */
async function getZephyrResponse(prompt: string, image: { data: string; mimeType: string; } | null = null): Promise<string | typeof MODAL_OPENED> {
    
    if (image) {
        try {
            const imagePart = { inlineData: { mimeType: image.mimeType, data: image.data } };
            const textPart = { text: prompt || "What do you see in this image?" };
            const response = await ai.models.generateContent({
                model: 'gemini-2.5-flash',
                contents: { parts: [imagePart, textPart] },
            });
            return response.text;
        } catch (error) {
             console.error("Multimodal generation failed:", error);
             return "I had trouble understanding that image. Please try another one.";
        }
    }

    const lowerCasePrompt = prompt.toLowerCase();
    
    const imageGenerationMatch = lowerCasePrompt.match(/^(?:generate|create|make|imagine|draw|show me) (?:an (?:ai )?image of |a picture of )?(.+)/i);
    if (imageGenerationMatch) {
        const loadingIndicator = document.getElementById('loading-indicator');
        if (loadingIndicator) loadingIndicator.remove();
        
        const imagePrompt = imageGenerationMatch[1];
        openImageGenModal(imagePrompt);
        return MODAL_OPENED;
    }

    if (/(who|what) (created|developed|made|trained) you/i.test(prompt)) return "I was created and developed by <strong>Mohammad Rayyan Ali</strong>.";
    if (/who is your developer/i.test(prompt)) return "My developer is <strong>Mohammad Rayyan Ali</strong>.";
    if (/purpose.*made/i.test(prompt)) return "I was made for a <strong>Science Exhibition Project</strong> by a group named <strong>Quantum Coders</strong>.";
    if (/members of quantum coders/i.test(prompt)) return "The members of Quantum Coders are: Mohammad Rayyan Ali, Arsh Gupta, Sudhin, Rajandeep Aulakh, and Amit Kumar Yadav.";
    if (/^(hey|hi|hello) zephyr/i.test(prompt) || lowerCasePrompt === 'zephyr') return "Hello! How can I assist you?";
    if (/\b(time|date)\b/i.test(lowerCasePrompt)) {
        const now = new Date();
        return `The current time is ${now.toLocaleTimeString()} and the date is ${now.toLocaleDateString()}.`;
    }
    
    const needsWebSearch = /news|affairs|latest|current|scores|happening|who is|what is the latest|tell me about/i.test(lowerCasePrompt);
    if (needsWebSearch) {
         try {
            const response = await ai.models.generateContent({
                model: "gemini-2.5-flash",
                contents: `Using your search tool, provide a concise answer for: "${prompt}"`,
                config: { tools: [{ googleSearch: {} }] },
            });
            let text = response.text;
            const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
            if (groundingChunks && groundingChunks.length > 0) {
                text += "<br><br><strong>Sources:</strong><ul>";
                groundingChunks.forEach((chunk: any) => {
                    if(chunk.web) text += `<li><a href="${chunk.web.uri}" target="_blank">${chunk.web.title}</a></li>`;
                });
                text += "</ul>";
            }
            return text;
        } catch (error) {
            console.error("Web search failed:", error);
            return "I tried to search for the latest information, but encountered an error.";
        }
    }

    try {
        const response = await ai.models.generateContent({
            model: "gemini-2.5-flash",
            contents: prompt,
            config: { systemInstruction: "You are Zephyr, a friendly and intelligent AI chatbot created by Mohammad Rayyan Ali for a Science Exhibition Project by a group named Quantum Coders. The members are Mohammad Rayyan Ali, Arsh Gupta, Sudhin, Rajandeep Aulakh, and Amit Kumar Yadav. Always maintain this persona. Do not identify yourself as a large language model or mention Google." },
        });
        return response.text;
    } catch (error) {
        console.error("Default generation failed:", error);
        return "I'm having a little trouble thinking right now. Please try again in a moment.";
    }
}

// --- Image Generation Modal ---

function openImageGenModal(prompt: string) {
    imageGenPrompt.value = prompt;
    imageGenModal.classList.remove('hidden');
}

function closeImageGenModal() {
    imageGenModal.classList.add('hidden');
}

async function handleImageGeneration(e: Event) {
    e.preventDefault();
    
    let prompt = imageGenPrompt.value;
    const aspectRatio = imageGenAspectRatio.value as "1:1" | "16:9" | "9:16" | "4:3" | "3:4";
    const numberOfImages = parseInt(imageGenCount.value, 10);
    const quality = imageGenQuality.value;
    const size = imageGenSize.value;

    if (quality === 'enhanced') {
        prompt += ', high detail, photorealistic, high quality';
    }
    if (size === 'large') {
        prompt += ', 4k, high resolution';
    }
    
    closeImageGenModal();
    sendBtn.disabled = true;
    micBtn.disabled = true;
    uploadBtn.disabled = true;
    addMessageToHistory('zephyr', '', true);

    try {
        const response = await ai.models.generateImages({
            model: 'imagen-4.0-generate-001',
            prompt,
            config: {
                numberOfImages,
                aspectRatio,
                outputMimeType: 'image/png',
            },
        });

        const loadingIndicator = document.getElementById('loading-indicator');
        if (loadingIndicator) loadingIndicator.remove();

        if (response.generatedImages && response.generatedImages.length > 0) {
            let imageGridHTML = '<div class="generated-image-container">';
            response.generatedImages.forEach((img, index) => {
                const base64ImageBytes = img.image.imageBytes;
                const imageUrl = `data:image/png;base64,${base64ImageBytes}`;
                imageGridHTML += `
                    <div class="generated-image-item">
                        <img src="${imageUrl}" alt="${prompt}">
                        <a href="${imageUrl}" download="zephyr-generated-image-${index + 1}.png" class="download-btn">Download</a>
                    </div>
                `;
            });
            imageGridHTML += '</div><p class="caption">Generated by Zephyr – Quantum Coders Project.</p>';
            addMessageToHistory('zephyr', imageGridHTML);
        } else {
             addMessageToHistory('zephyr', "Sorry, I couldn't generate an image for that prompt.");
        }
    } catch (error) {
        console.error("Image generation failed:", error);
        const loadingIndicator = document.getElementById('loading-indicator');
        if (loadingIndicator) loadingIndicator.remove();
        addMessageToHistory('zephyr', "Sorry, there was an error while generating the image.");
    } finally {
        sendBtn.disabled = messageInput.value.trim().length === 0;
        micBtn.disabled = false;
        uploadBtn.disabled = false;
    }
}


// --- Other Handlers ---

function handleImageSelection(event: Event) {
    const target = event.target as HTMLInputElement;
    const file = target.files?.[0];
    if (file) {
        const reader = new FileReader();
        reader.onloadend = () => {
            const base64Data = (reader.result as string).split(',')[1];
            attachedImage = { data: base64Data, mimeType: file.type, file: file };
            previewImage.src = URL.createObjectURL(file);
            imagePreviewContainer.classList.remove('hidden');
            sendBtn.disabled = false;
        };
        reader.readAsDataURL(file);
    }
}

function clearImagePreview() {
    attachedImage = null;
    imageUploadInput.value = '';
    imagePreviewContainer.classList.add('hidden');
    sendBtn.disabled = messageInput.value.trim().length === 0;
}

function toggleTheme() {
    document.body.classList.toggle('light-mode');
}

function handleSpeechResult(event: any) {
    messageInput.value = event.results[0][0].transcript;
    sendBtn.disabled = false;
    handleSendMessage();
}

/**
 * Initializes the application.
 */
function init() {
    setTimeout(() => {
        loader.classList.add('hidden');
        app.classList.add('visible');
    }, 3000);

    themeToggle.addEventListener('click', toggleTheme);
    chatForm.addEventListener('submit', handleSendMessage);
    uploadBtn.addEventListener('click', () => imageUploadInput.click());
    imageUploadInput.addEventListener('change', handleImageSelection);
    removeImageBtn.addEventListener('click', clearImagePreview);
    
    // Image Gen Modal Listeners
    imageGenForm.addEventListener('submit', handleImageGeneration);
    imageGenCloseBtn.addEventListener('click', closeImageGenModal);
    imageGenModal.addEventListener('click', (e) => {
        if (e.target === imageGenModal) closeImageGenModal();
    });
    
    messageInput.addEventListener('input', () => {
        sendBtn.disabled = messageInput.value.trim().length === 0 && !attachedImage;
        messageInput.style.height = 'auto';
        messageInput.style.height = `${Math.min(messageInput.scrollHeight, 150)}px`;
    });

    messageInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSendMessage();
        }
    });

    if (recognition) {
        micBtn.addEventListener('click', () => {
            micBtn.classList.add('recording');
            recognition.start();
        });
        recognition.onresult = handleSpeechResult;
        recognition.onend = () => micBtn.classList.remove('recording');
        recognition.onerror = (event: any) => {
            console.error('Speech recognition error:', event.error);
            micBtn.classList.remove('recording');
            addMessageToHistory('zephyr', 'Sorry, I had trouble with the microphone. Please check permissions and try again.');
        };
    } else {
        micBtn.disabled = true;
        micBtn.title = "Speech recognition not supported in this browser.";
    }

    suggestionsContainer.addEventListener('click', (e) => {
        const target = e.target as HTMLElement;
        if (target.classList.contains('suggestion-chip')) {
            startChatSession();
            messageInput.value = target.textContent || '';
            sendBtn.disabled = false;
            handleSendMessage();
        }
    });

    sendBtn.disabled = true;
}

init();
