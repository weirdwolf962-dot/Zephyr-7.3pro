
import { GoogleGenAI, Chat, Modality, GenerateContentResponse } from "@google/genai";

// This is a global type, but TS needs it defined.
declare const marked: {
  parse(markdown: string): string;
};

// Fix: Add minimal type definitions for Web Speech API as it's not available in the TS environment.
interface SpeechRecognitionErrorEvent extends Event {
  readonly error: string;
}
interface SpeechRecognitionAlternative {
  readonly transcript: string;
  readonly confidence: number;
}
interface SpeechRecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  item(index: number): SpeechRecognitionAlternative;
  [index: number]: SpeechRecognitionAlternative;
}
interface SpeechRecognitionResultList {
  readonly length: number;
  item(index: number): SpeechRecognitionResult;
  [index: number]: SpeechRecognitionResult;
}
interface SpeechRecognitionEvent extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultList;
}
interface SpeechRecognition extends EventTarget {
  continuous: boolean;
  lang: string;
  interimResults: boolean;
  onstart: () => void;
  onend: () => void;
  onerror: (event: SpeechRecognitionErrorEvent) => void;
  onresult: (event: SpeechRecognitionEvent) => void;
  start(): void;
  stop(): void;
}
declare var SpeechRecognition: {
  prototype: SpeechRecognition;
  new(): SpeechRecognition;
};
declare var webkitSpeechRecognition: {
  prototype: SpeechRecognition;
  new(): SpeechRecognition;
};

// Extend the Window interface for SpeechRecognition
declare global {
    interface Window {
        SpeechRecognition: typeof SpeechRecognition;
        webkitSpeechRecognition: typeof SpeechRecognition;
    }
}

interface Message {
  role: 'user' | 'model';
  text: string;
  sources?: { uri: string; title: string }[];
  imageUrl?: string;
  isGenerating?: boolean;
}

interface ChatSession {
    id: string;
    title: string;
    messages: Message[];
}

interface AppState {
  messages: Message[];
  isLoading: boolean;
  isChatActive: boolean;
  isListening: boolean;
  history: ChatSession[];
  currentChatId: string | null;
}

document.addEventListener('DOMContentLoaded', () => {
    // Fix: Use process.env.API_KEY to initialize the Google GenAI client, as per the coding guidelines.
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    let chat: Chat | null = null;

    const state: AppState = {
      messages: [],
      isLoading: false,
      isChatActive: false,
      isListening: false,
      history: [],
      currentChatId: null,
    };

    const messageContainer = document.querySelector('.messages');
    const messageInput = document.getElementById('messageInput') as HTMLTextAreaElement;
    const sendButton = document.getElementById('sendButton') as HTMLButtonElement;
    const themeToggleButton = document.getElementById('theme-toggle') as HTMLButtonElement;
    const micButton = document.getElementById('micButton') as HTMLButtonElement;
    const newChatButton = document.getElementById('new-chat-button') as HTMLButtonElement;
    const historyList = document.getElementById('history-list') as HTMLUListElement;
    const menuToggleButton = document.getElementById('menu-toggle') as HTMLButtonElement;
    const sidebar = document.getElementById('history-sidebar') as HTMLElement;
    const backdrop = document.getElementById('backdrop') as HTMLElement;
    const loadingOverlay = document.getElementById('loading-overlay') as HTMLElement;
    const chipContainer = document.querySelector('.chip-container') as HTMLElement;

    function createChatInstance(messages: Message[] = []) {
        const geminiHistory = messages
            .filter(msg => !msg.imageUrl) // Don't include image messages in text history
            .map(msg => ({
                role: msg.role,
                parts: [{ text: msg.text }]
            }));
        
        chat = ai.chats.create({
            model: 'gemini-2.5-flash',
            config: {
                tools: [{ googleSearch: {} }],
            },
            history: geminiHistory,
        });
    }

    function updateUI() {
        // Update button states, body classes, etc.
        sendButton.disabled = state.isLoading || messageInput.value.trim() === '';
        micButton.disabled = state.isLoading;

        if (state.isListening) {
            micButton.classList.add('listening');
        } else {
            micButton.classList.remove('listening');
        }
        
        if (state.isChatActive) {
            document.body.classList.add('chat-active');
        } else {
            document.body.classList.remove('chat-active');
        }
    }

    // --- Unified Command Handlers ---
    const date = new Date();
    const localCommandHandlers = {
        'who are you|what is your name': "I am Zephyr. An AI assitant Made by Mohammad Rayyan Ali",
        '\\btime\\b': `The current time is ${date.toLocaleTimeString()}.`,
        '\\bdate\\b': `Today's date is ${date.toLocaleDateString()}.`,
        'who (made|created|coded|trained) you': "I was created by Mohammad Rayyan Ali.",
        'who are quantum coders': "Quantum coders is the Science exhibition group who created me for their project. The members are:\n\n1. Mohammad Rayyan Ali (My creator)\n2. Arsh Gupta\n3. Sudhin\n4. Rajandeep Aulakh\n5. Amit Kumar Yadav",
    };
    const imageGenRegex = /^(generate|create|draw|make)\s+an? image of\s+(.*)/i;
    const weatherRegex = /\b(weather|forecast|temperature|hot|cold|rain|snow|wind|sunny)\b/i;
    const locationRegex = /(?:in|for|at|of)\s+([a-zA-Z0-9\s,]+)/i;
    const trainStatusRegex = /\b(train|running)\s+(status|position)|train\s+number\b/i;
    const trainNumberRegex = /\b(\d{5})\b/; // Matches a 5-digit number
    const sportsRegex = /\b(sports? updates?|live (scores?|match(es)?|sports?)|latest scores?)\b/i;


    async function sendMessage() {
        const userMessage = messageInput.value.trim();
        if (userMessage === '' || state.isLoading) return;

        state.isLoading = true;
        if (!state.isChatActive) {
            state.isChatActive = true;
            // The first message becomes the title
            const newChatId = `chat_${Date.now()}`;
            state.currentChatId = newChatId;
            const newSession: ChatSession = {
                id: newChatId,
                title: userMessage.length > 30 ? userMessage.substring(0, 27) + '...' : userMessage,
                messages: [],
            };
            state.history.unshift(newSession);
            renderHistory();
            createChatInstance();
        }
        
        state.messages.push({ role: 'user', text: userMessage });
        // Add a placeholder for the model's response
        state.messages.push({ role: 'model', text: '', isGenerating: true });
        renderMessages();
        messageInput.value = '';
        updateUI();
        messageInput.style.height = 'auto'; // Reset height

        try {
            const lowerCasePrompt = userMessage.toLowerCase();
            let finalPrompt = userMessage;

            // 1. Check for local commands
            for (const pattern in localCommandHandlers) {
                if (new RegExp(pattern, 'i').test(lowerCasePrompt)) {
                    const lastMessage = state.messages[state.messages.length - 1];
                    lastMessage.text = localCommandHandlers[pattern as keyof typeof localCommandHandlers];
                    delete lastMessage.isGenerating;
                    // Early exit for local commands
                    state.isLoading = false;
                    saveCurrentChat();
                    renderMessages();
                    updateUI();
                    return;
                }
            }

            // 2. Check for image generation
            const imageGenMatch = userMessage.match(imageGenRegex);
            if (imageGenMatch) {
                const imagePrompt = imageGenMatch[2].trim();
                const lastMessage = state.messages[state.messages.length - 1];
                lastMessage.text = `Generating an image of "${imagePrompt}"...`;
                renderMessages(); // Update text to show "Generating..."
                
                try {
                    const response = await ai.models.generateImages({
                        model: 'imagen-4.0-generate-001',
                        prompt: imagePrompt,
                        config: {
                            numberOfImages: 1,
                            outputMimeType: 'image/jpeg',
                        },
                    });
                    
                    const image = response.generatedImages?.[0];
                    if (!image?.image?.imageBytes) {
                        throw new Error("API did not return a valid image.");
                    }

                    const base64ImageBytes = image.image.imageBytes;
                    lastMessage.text = `Here is the image of "${imagePrompt}" you requested.`;
                    lastMessage.imageUrl = `data:image/jpeg;base64,${base64ImageBytes}`;
                } catch (error) {
                    console.error("Image generation error:", error);
                    lastMessage.text = "Sorry, I couldn't generate the image. Please try again.";
                } finally {
                    delete lastMessage.isGenerating;
                    state.isLoading = false;
                    saveCurrentChat();
                    renderMessages();
                    updateUI();
                }
                return;
            }
            
            // 3. Check for special commands needing more info
            if (weatherRegex.test(lowerCasePrompt) && !lowerCasePrompt.match(locationRegex)) {
                 const lastMessage = state.messages[state.messages.length - 1];
                 lastMessage.text = "I can certainly provide a weather forecast. Which location are you interested in?";
                 delete lastMessage.isGenerating;
                 state.isLoading = false;
                 saveCurrentChat();
                 renderMessages();
                 updateUI();
                 return;
            }

            if ((trainStatusRegex.test(lowerCasePrompt) || trainNumberRegex.test(lowerCasePrompt)) && !lowerCasePrompt.match(trainNumberRegex)) {
                 const lastMessage = state.messages[state.messages.length - 1];
                 lastMessage.text = "I can fetch the live status for you. Please provide the 5-digit train number.";
                 delete lastMessage.isGenerating;
                 state.isLoading = false;
                 saveCurrentChat();
                 renderMessages();
                 updateUI();
                 return;
            }
            
            // 4. Check for commands that modify the prompt
            const trainNumberMatch = lowerCasePrompt.match(trainNumberRegex);
            if (trainNumberMatch) {
                 const trainNumber = trainNumberMatch[1];
                 finalPrompt = `Provide the detailed real-time live running status for Indian Railways train number ${trainNumber}. Include its current location, last crossed station, next stop, any delays, and expected arrival time at the next stop. Present the information in a clear and easy-to-read format.`;
            } else if (sportsRegex.test(lowerCasePrompt)) {
                 finalPrompt = `Provide a real-time summary of major live sports matches currently happening. Include details like the sport, the teams or players involved, the current score, and the stage of the game (e.g., time, quarter, set).`;
            }
            
            // 5. Default to Gemini chat
            if (!chat) {
                console.error("Chat instance is not initialized.");
                const lastMessage = state.messages[state.messages.length - 1];
                lastMessage.text = "Sorry, something went wrong. Please try starting a new chat.";
                delete lastMessage.isGenerating;
                state.isLoading = false;
                renderMessages();
                updateUI();
                saveCurrentChat();
                return;
            }
            
            let fullText = '';
            let sources: { uri: string; title: string }[] = [];
            const result = await chat.sendMessageStream({ message: finalPrompt });
            
            for await (const chunk of result) {
                const chunkText = chunk.text;
                if (chunkText) {
                    fullText += chunkText;
                    // Update the last message (the placeholder) in real-time
                    state.messages[state.messages.length - 1].text = fullText;
                    renderMessages();
                }

                const groundingMetadata = chunk.candidates?.[0]?.groundingMetadata;
                if (groundingMetadata?.groundingChunks) {
                    sources = groundingMetadata.groundingChunks
                        .map((c: any) => c.web)
                        .filter(Boolean)
                        .map((web: any) => ({ uri: web.uri, title: web.title }))
                        .filter((source, index, self) => 
                            index === self.findIndex((s) => s.uri === source.uri)
                        );
                }
            }
            // Final update for the completed message
            const lastMessage = state.messages[state.messages.length - 1];
            lastMessage.text = fullText;
            lastMessage.sources = sources.length > 0 ? sources : undefined;
            delete lastMessage.isGenerating;

        } catch (error) {
            console.error("Error sending message:", error);
            const lastMessage = state.messages[state.messages.length - 1];
            lastMessage.text = "Sorry, I encountered an error. Please try again.";
            delete lastMessage.isGenerating;
        } finally {
            state.isLoading = false;
            saveCurrentChat();
            renderMessages();
            updateUI();
        }
    }

    function renderMessages() {
        if (!messageContainer) return;
        messageContainer.innerHTML = '';
        
        state.messages.forEach(msg => {
            const bubble = document.createElement('div');
            bubble.classList.add('message-bubble', msg.role);
            
            if (msg.isGenerating) {
                bubble.innerHTML = `
                    <div class="loading-indicator">
                        <span></span><span></span><span></span>
                    </div>
                `;
            } else {
                 // Use marked to parse markdown content
                let contentHTML = marked.parse(msg.text);
                
                if (msg.imageUrl) {
                     const promptForFilename = state.messages[state.messages.length - 2]?.text || 'generated-image';
                     const filename = promptForFilename.replace(/[^a-z0-9]/gi, '_').toLowerCase() + '.png';
                    contentHTML += `
                        <div class="generated-image-container">
                            <img src="${msg.imageUrl}" alt="Generated image" class="generated-image">
                            <a href="${msg.imageUrl}" download="${filename}" class="download-image-button" aria-label="Download image">
                               <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                            </a>
                        </div>
                    `;
                }

                if (msg.sources && msg.sources.length > 0) {
                    contentHTML += `
                        <div class="sources">
                            <p>Sources:</p>
                            <ol>
                                ${msg.sources.map(source => `<li><a href="${source.uri}" target="_blank" rel="noopener noreferrer">${source.title || source.uri}</a></li>`).join('')}
                            </ol>
                        </div>
                    `;
                }
                bubble.innerHTML = contentHTML;
            }
            
            messageContainer.appendChild(bubble);
        });

        messageContainer.scrollTop = messageContainer.scrollHeight;
        updateUI();
    }

    function renderHistory() {
        if (!historyList) return;
        historyList.innerHTML = '';
        state.history.forEach(session => {
            const li = document.createElement('li');
            li.classList.add('history-item');
            if (session.id === state.currentChatId) {
                li.classList.add('active');
            }
            li.dataset.id = session.id;

            const deleteBg = document.createElement('div');
            deleteBg.classList.add('history-item-delete-bg');
            deleteBg.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>`;

            const content = document.createElement('div');
            content.classList.add('history-item-content');
            content.innerHTML = `<span>${session.title}</span>`;

            li.appendChild(deleteBg);
            li.appendChild(content);
            
            historyList.appendChild(li);

            // --- Swipe/Drag to Delete Logic ---
            let isDragging = false;
            let startX = 0;
            let currentX = 0;
            const dragThreshold = -80; // Pixels to drag before deleting
            let movedEnoughToPreventClick = false;
            const clickMoveThreshold = 5; // Min pixels moved to be considered a drag

            // Unified handler start
            const handleDragStart = (clientX: number) => {
                isDragging = true;
                startX = clientX;
                currentX = 0;
                movedEnoughToPreventClick = false;
                content.classList.add('swiping');
                // Add move/end listeners to the window to track movement anywhere
                window.addEventListener('mousemove', handleMouseMove);
                window.addEventListener('mouseup', handleDragEnd);
                window.addEventListener('touchmove', handleTouchMove, { passive: false });
                window.addEventListener('touchend', handleDragEnd);
            };
            
            // Unified handler move
            const handleDragMove = (clientX: number) => {
                if (!isDragging) return;
                currentX = clientX - startX;
                
                if (Math.abs(currentX) > clickMoveThreshold) {
                    movedEnoughToPreventClick = true;
                }

                // Only allow dragging to the left
                if (currentX < 0) {
                    content.style.transform = `translateX(${currentX}px)`;
                } else {
                    // Add some resistance for dragging right
                    content.style.transform = `translateX(${currentX / 3}px)`;
                }
            };

            // Unified handler end
            const handleDragEnd = () => {
                if (!isDragging) return;
                isDragging = false;
                
                content.classList.remove('swiping');
                // Remove window listeners
                window.removeEventListener('mousemove', handleMouseMove);
                window.removeEventListener('mouseup', handleDragEnd);
                window.removeEventListener('touchmove', handleTouchMove);
                window.removeEventListener('touchend', handleDragEnd);

                if (currentX < dragThreshold) {
                    deleteChat(session.id);
                } else {
                    // Reset position
                    content.style.transform = 'translateX(0)';
                }
            };

            // Mouse specific handlers
            const handleMouseDown = (e: MouseEvent) => {
                if (e.button !== 0) return; // Only for left click
                e.preventDefault();
                handleDragStart(e.clientX);
            };
            const handleMouseMove = (e: MouseEvent) => {
                handleDragMove(e.clientX);
            };

            // Touch specific handlers
            const handleTouchStart = (e: TouchEvent) => {
                if (e.touches.length > 1) return;
                handleDragStart(e.touches[0].clientX);
            };
            const handleTouchMove = (e: TouchEvent) => {
                e.preventDefault(); // Prevent scrolling while swiping
                handleDragMove(e.touches[0].clientX);
            };
            
            // Add event listeners
            li.addEventListener('mousedown', handleMouseDown);
            li.addEventListener('touchstart', handleTouchStart, { passive: true });

            // Click handler to load chat
            li.addEventListener('click', (e) => {
                if (movedEnoughToPreventClick) {
                    e.preventDefault();
                    e.stopPropagation();
                } else {
                    loadChat(session.id);
                }
            });
        });
    }

    function loadHistory() {
        const savedHistory = localStorage.getItem('zephyr_chat_history');
        if (savedHistory) {
            state.history = JSON.parse(savedHistory);
            renderHistory();
        }
    }

    function saveHistory() {
        localStorage.setItem('zephyr_chat_history', JSON.stringify(state.history));
    }

    function saveCurrentChat() {
        if (!state.currentChatId) return;
        const currentSession = state.history.find(s => s.id === state.currentChatId);
        if (currentSession) {
            currentSession.messages = [...state.messages];
            saveHistory();
        }
    }

    function startNewChat() {
        state.currentChatId = null;
        state.messages = [];
        state.isChatActive = false;
        chat = null; // Reset chat instance
        renderMessages();
        renderHistory();
        updateUI();
        messageInput.value = '';
        messageInput.focus();
        // Close sidebar on mobile after starting new chat
        if (window.innerWidth <= 1024) {
            sidebar.classList.remove('visible');
            backdrop.classList.remove('visible');
        }
    }

    function loadChat(id: string) {
        const session = state.history.find(s => s.id === id);
        if (session) {
            state.currentChatId = id;
            state.messages = [...session.messages]; // Use a copy
            state.isChatActive = true;
            createChatInstance(state.messages);
            renderMessages();
            renderHistory();
            updateUI();
        }
        // Close sidebar on mobile after loading a chat
        if (window.innerWidth <= 1024) {
            sidebar.classList.remove('visible');
            backdrop.classList.remove('visible');
        }
    }

    function deleteChat(id: string) {
        const itemToDelete = document.querySelector(`.history-item[data-id="${id}"]`) as HTMLLIElement;
        if (itemToDelete) {
            itemToDelete.classList.add('deleting');
            itemToDelete.addEventListener('animationend', () => {
                state.history = state.history.filter(s => s.id !== id);
                saveHistory();

                if (state.currentChatId === id) {
                    startNewChat();
                } else {
                    renderHistory(); // Re-render without the deleted item
                }
            }, { once: true });
        }
    }

    // --- Theme Toggle ---
    function setupTheme() {
        const savedTheme = localStorage.getItem('zephyr_theme') || 'dark';
        document.documentElement.setAttribute('data-theme', savedTheme);
        
        const icon = savedTheme === 'dark' 
            ? `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>` // Moon
            : `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>`; // Sun
        themeToggleButton.innerHTML = icon;
        
        themeToggleButton.addEventListener('click', () => {
            const currentTheme = document.documentElement.getAttribute('data-theme');
            const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
            document.documentElement.setAttribute('data-theme', newTheme);
            localStorage.setItem('zephyr_theme', newTheme);
            setupTheme(); // Re-run to update icon
        });
    }

    // --- Speech Recognition ---
    const SpeechRecognitionAPI = window.SpeechRecognition || window.webkitSpeechRecognition;
    let recognition: SpeechRecognition | null = null;
    if (SpeechRecognitionAPI) {
        recognition = new SpeechRecognitionAPI();
        recognition.continuous = true;
        recognition.interimResults = true;

        recognition.onstart = () => {
            state.isListening = true;
            updateUI();
        };

        recognition.onend = () => {
            state.isListening = false;
            updateUI();
        };

        recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
            console.error('Speech recognition error:', event.error);
            state.isListening = false;
            updateUI();
        };

        recognition.onresult = (event: SpeechRecognitionEvent) => {
            let interimTranscript = '';
            let finalTranscript = '';

            for (let i = event.resultIndex; i < event.results.length; ++i) {
                if (event.results[i].isFinal) {
                    finalTranscript += event.results[i][0].transcript;
                } else {
                    interimTranscript += event.results[i][0].transcript;
                }
            }
            
            messageInput.value = messageInput.value.split('\n')[0] + finalTranscript + interimTranscript;
            updateUI();
        };
        
        micButton.addEventListener('click', () => {
            if (!recognition) return;
            if (state.isListening) {
                recognition.stop();
            } else {
                recognition.start();
            }
        });

    } else {
        micButton.style.display = 'none';
    }

    // --- Event Listeners ---
    sendButton.addEventListener('click', sendMessage);
    messageInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendMessage();
        }
    });

    messageInput.addEventListener('input', () => {
        updateUI();
        // Auto-resize textarea
        messageInput.style.height = 'auto';
        messageInput.style.height = (messageInput.scrollHeight) + 'px';
    });

    newChatButton.addEventListener('click', startNewChat);

    menuToggleButton.addEventListener('click', () => {
        sidebar.classList.toggle('visible');
        backdrop.classList.toggle('visible');
    });

    backdrop.addEventListener('click', () => {
        sidebar.classList.remove('visible');
        backdrop.classList.remove('visible');
    });

    chipContainer.addEventListener('click', (e) => {
        const target = e.target as HTMLElement;
        if (target.classList.contains('chip')) {
            messageInput.value = target.textContent || '';
            sendMessage();
        }
    });


    // --- Initialization ---
    function init() {
        // Hide loading overlay after a delay
        setTimeout(() => {
            loadingOverlay.classList.add('hidden');
        }, 2500);

        setupTheme();
        loadHistory();
        updateUI();
        messageInput.focus();
    }

    init();
});
