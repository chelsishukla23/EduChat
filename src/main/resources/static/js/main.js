'use strict';

// --- DOM Element Variables ---
// Ensure these elements exist in your HTML with the correct IDs!
const usernamePage = document.querySelector('#username-page');
const chatPage = document.querySelector('#chat-page');
const usernameForm = document.querySelector('#usernameForm');
const messageForm = document.querySelector('#messageForm');
const messageArea = document.querySelector('#messageArea');
const connectingElement = document.querySelector('.connecting');
const regularInputArea = document.querySelector('#regularInputArea');
const doubtInputArea = document.querySelector('#doubtInputArea');
const messageRegularInput = document.querySelector('#messageRegular');
const messageDoubtInput = document.querySelector('#messageDoubt');
const doubtTopicInput = document.querySelector('#doubtTopicInput');
const doubtModeBtn = document.querySelector('#doubtModeBtn');
const viewFilterBtn = document.querySelector('#viewFilterBtn');
const topicFilterDisplay = document.querySelector('#topicFilterDisplay');
const topicFilterValue = document.querySelector('#topicFilterValue');
const clearFilterBtn = document.querySelector('#clearFilterBtn');
const replyToDoubtIdInput = document.querySelector('#replyToDoubtId');
const replyingIndicator = document.querySelector('#replyingIndicator');
const cancelReplyBtn = document.querySelector('#cancelReplyBtn');

// --- State Variables ---
let stompClient = null;
let username = null;
let isDoubtModeOn = false;
let currentViewFilter = 'all'; // 'all' or 'doubts_only'
let currentTopicFilter = null;

const colors = ['#2196F3', '#32c787', '#00BCD4', '#ff5652', '#ffc107', '#ff85af', '#FF9800', '#39bbb0'];

// --- Logging Helpers ---
function logError(message, error = null, context = null) {
    console.error(`!!! ERROR !!! ${message}`, { error, context });
    // alert(`Error: ${message}. Check F12 Console.`); // Optional: alert user on critical errors
}
function logWarn(message, context = null) { console.warn(`[WARN] ${message}`, context || ''); }
function logInfo(message, context = null) { console.log(`[INFO] ${message}`, context || ''); }
function logDebug(message, context = null) { console.log(`[DEBUG] ${message}`, context || ''); } // For very detailed logs

// --- Connection ---
function connect(event) {
    event.preventDefault();
    username = document.querySelector('#name')?.value.trim(); // Optional chaining '?'
    if (!username) { logError("Username is empty."); alert("Please enter a username."); return; }
    if (!usernamePage || !chatPage) { logError("Username/Chat page elements not found!"); return; }
    usernamePage.classList.add('hidden');
    chatPage.classList.remove('hidden');
    logInfo("Attempting WebSocket connection as:", username);
    try {
        const socket = new SockJS('/ws');
        stompClient = Stomp.over(socket);
        stompClient.debug = null;
        // Increase connection timeout if needed (default is often 10s)
        // stompClient.connect({}, onConnected, onError, { timeout: 20000 });
        stompClient.connect({}, onConnected, onError);
    } catch (error) {
        logError("SockJS/STOMP Initialization Failed", error);
        alert("Failed to initialize connection. Check console.");
    }
}

function onConnected() {
    logInfo("WebSocket Connected. Setting up...");
    try {
        // Check stompClient state
        if (!stompClient || !stompClient.connected) {
            logError("onConnected called but stompClient not connected!"); return;
        }
        stompClient.subscribe('/topic/public', onMessageReceived, (errorFrame) => {
            logError("Subscription failed", errorFrame); // Handle subscription errors
        });
        logInfo("Subscribed to /topic/public.");
        stompClient.send("/app/chat.addUser", {}, JSON.stringify({ sender: username, type: 'JOIN' }));
        logInfo("JOIN message sent for", username);
        if (connectingElement) connectingElement.style.display = 'none';
        setupUIEventListeners(); // Setup listeners only after connection
        updateInputAreaVisibility(); // Set initial input state
        applyFilters(); // Apply default view
    } catch (error) {
        logError("Error during onConnected tasks", error);
    }
}

function onError(error) { // error can be a frame or an error object/string
    logError("WebSocket Connection/Protocol Error", error);
    if (connectingElement) {
        connectingElement.textContent = 'Connection Lost! Please refresh.';
        connectingElement.style.color = 'red';
        connectingElement.style.display = 'block';
    }
    stompClient = null; // Reset client
    alert("WebSocket connection lost or failed. Please refresh the page.");
}

// --- Sending Messages ---
function sendMessage(event) {
    event.preventDefault();
    let messageContent = '';
    let isReply = !!replyToDoubtIdInput?.value; // Check if input exists and has value
    let chatMessage = { sender: username, content: '', isDoubt: isDoubtModeOn, isReply: isReply, type: 'CHAT', doubtTopic: null, replyToId: null };

    // Determine content source and message details
    if (isReply) {
        messageContent = messageRegularInput?.value.trim();
        chatMessage.replyToId = replyToDoubtIdInput.value; // Assume value exists from isReply check
        chatMessage.type = 'REPLY';
        chatMessage.isDoubt = false;
        logDebug("Preparing REPLY message content from messageRegularInput");
    } else if (isDoubtModeOn) {
        messageContent = messageDoubtInput?.value.trim();
        const doubtTopic = doubtTopicInput?.value.trim();
        chatMessage.doubtTopic = doubtTopic ? doubtTopic : "General";
        chatMessage.type = 'DOUBT';
        logDebug("Preparing DOUBT message content from messageDoubtInput");
    } else {
        messageContent = messageRegularInput?.value.trim();
        chatMessage.type = 'CHAT';
        logDebug("Preparing CHAT message content from messageRegularInput");
    }

    if (!messageContent) {
        logInfo("Attempted to send empty message.");
        if (isReply || !isDoubtModeOn) messageRegularInput?.focus();
        else messageDoubtInput?.focus();
        return;
    }
    chatMessage.content = messageContent;

    if (stompClient && stompClient.connected) {
        logInfo("-> Sending Message:", chatMessage);
        try {
            stompClient.send("/app/chat.sendMessage", {}, JSON.stringify(chatMessage));
            // Clear relevant inputs
            if (isReply || !isDoubtModeOn) { if (messageRegularInput) messageRegularInput.value = ''; }
            if (isDoubtModeOn) { if (messageDoubtInput) messageDoubtInput.value = ''; }
            cancelReplyMode(); // Always reset reply state
        } catch (error) { logError("Error during stompClient.send()", error, chatMessage); }
    } else {
        logError("Cannot send message - STOMP client disconnected or null.");
        alert("Connection issue. Cannot send message. Please refresh.");
    }
}

// --- Receiving Messages & Rendering ---
function onMessageReceived(payload) {
    logDebug("<- Raw Payload Received:", payload?.body); // Use optional chaining
    let message;
    try {
        if (!payload || !payload.body) { throw new Error("Received empty payload or body"); }
        message = JSON.parse(payload.body);
        logInfo("<- Parsed Message:", message);

        // Validate structure
        if (!message || !message.type || !message.sender) throw new Error("Invalid message structure");
        if (!['JOIN', 'LEAVE'].includes(message.type) && typeof message.content !== 'string') throw new Error("Invalid message content");

        const messageElement = document.createElement('li');

        // Set Data Attributes (Check existence before setting)
        if (message.type) messageElement.dataset.messageType = message.type;
        if (message.sender) messageElement.dataset.sender = message.sender;
        if (message.doubtId) messageElement.dataset.doubtId = message.doubtId;
        if (message.doubtTopic) messageElement.dataset.doubtTopic = message.doubtTopic;
        if (message.replyToId) messageElement.dataset.replyToId = message.replyToId;
        logDebug(" -> Set data attributes:", messageElement.dataset);

        // --- Render Different Message Types ---
        if (message.type === 'JOIN' || message.type === 'LEAVE') {
            messageElement.classList.add('event-message');
            messageElement.textContent = `${message.sender} ${message.type === 'JOIN' ? 'joined!' : 'left!'}`;
        } else if (['CHAT', 'DOUBT', 'REPLY'].includes(message.type)) {
            messageElement.classList.add('chat-message');

            // Apply Type-Specific Class to LI for Highlighting/Filtering
            let liTypeClass = '';
            if (message.type === 'DOUBT') liTypeClass = 'doubt-message';
            if (message.type === 'REPLY') liTypeClass = 'reply-message';
            if (liTypeClass) {
                messageElement.classList.add(liTypeClass);
                logDebug(` -> Applied .${liTypeClass} to LI`);
            } else {
                messageElement.classList.add('regular-chat-message'); // Add class for regular chat LI if needed
                logDebug(` -> Applied .regular-chat-message to LI`);
            }


            // Avatar
            const avatarElement = document.createElement('i');
            avatarElement.classList.add('avatar');
            avatarElement.textContent = message.sender[0].toUpperCase();
            avatarElement.style.backgroundColor = getAvatarColor(message.sender);
            messageElement.appendChild(avatarElement);

            // Message Content Wrapper
            const contentElement = document.createElement('div');
            contentElement.classList.add('message-content');

            // Message Bubble
            const bubbleElement = document.createElement('div');
            bubbleElement.classList.add('message-bubble');
            if (message.type === 'DOUBT') bubbleElement.classList.add('doubt-bubble');
            else if (message.type === 'REPLY') bubbleElement.classList.add('reply-bubble');
            else bubbleElement.classList.add('regular-chat');

            // Sender
            const senderInfoElement = document.createElement('div');
            senderInfoElement.classList.add('sender-info');
            senderInfoElement.textContent = message.sender;
            bubbleElement.appendChild(senderInfoElement);

            // Doubt Topic
            if (message.type === 'DOUBT' && message.doubtTopic) {
                const topicDiv = document.createElement('div');
                topicDiv.classList.add('doubt-topic-display');
                topicDiv.textContent = message.doubtTopic;
                topicDiv.dataset.topicValue = message.doubtTopic; // Store value for click
                bubbleElement.appendChild(topicDiv);
            }

            // Message Text
            const textElement = document.createElement('p');
            textElement.classList.add('message-text');
            textElement.textContent = message.content;
            bubbleElement.appendChild(textElement);

            // "Answer this doubt" Button
            if (message.type === 'DOUBT' && message.doubtId) {
                const answerButton = document.createElement('button');
                answerButton.textContent = 'Answer this doubt';
                answerButton.classList.add('answer-doubt-button');
                const doubtIdForReply = message.doubtId; // Capture needed values
                const senderForReply = message.sender;
                answerButton.onclick = (event) => { // Assign click handler
                    event.stopPropagation();
                    logInfo(`UI: 'Answer' button clicked. ID: ${doubtIdForReply}, Sender: ${senderForReply}`);
                    prepareReply(doubtIdForReply, senderForReply); // Call prepare function
                };
                bubbleElement.appendChild(answerButton);
            } else if (message.type === 'DOUBT' && !message.doubtId) {
                 logError("DOUBT message arrived without doubtId!", null, message);
            }

            contentElement.appendChild(bubbleElement);
            messageElement.appendChild(contentElement);
        } else {
             logError("<- Unknown message type received, skipping render.", null, message);
             return; // Don't append unknown types
        }

        // Append to DOM *before* filtering might hide it
        if (messageArea) {
             messageArea.appendChild(messageElement);
             logDebug(" -> Appended message element to DOM.");
             applyFilters(); // Apply filters *after* appending
             scrollToBottom();
        } else {
             logError("Cannot append message - messageArea element not found!");
        }

    } catch (e) {
        logError("<- Error parsing or processing received message", e, { payloadBody: payload ? payload.body : 'Payload undefined' });
    }
}

// --- UI Interaction ---

function toggleDoubtMode() {
    if (!doubtModeBtn) { logError("Doubt Mode Button not found!"); return; }
    isDoubtModeOn = !isDoubtModeOn;
    logInfo(`UI: Doubt Mode Toggled -> ${isDoubtModeOn}`);
    doubtModeBtn.textContent = isDoubtModeOn ? 'Doubt Mode: On' : 'Doubt Mode: Off';
    doubtModeBtn.classList.toggle('doubt-mode-on', isDoubtModeOn);
    doubtModeBtn.classList.toggle('doubt-mode-off', !isDoubtModeOn);
    updateInputAreaVisibility();
    cancelReplyMode();
}

function toggleViewFilter() {
    if (!viewFilterBtn) { logError("View Filter Button not found!"); return; }
    currentViewFilter = (currentViewFilter === 'all') ? 'doubts_only' : 'all';
    logInfo(`UI: View Filter Toggled -> ${currentViewFilter}`);
    viewFilterBtn.textContent = (currentViewFilter === 'all') ? 'All Messages' : 'Doubts Only';
    viewFilterBtn.classList.toggle('view-all', currentViewFilter === 'all');
    viewFilterBtn.classList.toggle('view-doubts', currentViewFilter === 'doubts_only');
    if (currentViewFilter === 'all') {
        clearTopicFilter(false); // Clear topic state if switching to 'all'
    }
    applyFilters();
}

function updateInputAreaVisibility() {
    if (!regularInputArea || !doubtInputArea) { logError("Input area elements not found!"); return; }
    logInfo("UI: Updating input area visibility. Doubt mode on?", isDoubtModeOn);
    regularInputArea.style.display = isDoubtModeOn ? 'none' : 'block';
    doubtInputArea.style.display = isDoubtModeOn ? 'flex' : 'none';
    setTimeout(() => { // Focus after potential display change
        try {
            if (isDoubtModeOn) doubtTopicInput?.focus();
            else if (!replyToDoubtIdInput?.value) messageRegularInput?.focus();
        } catch (e) { logWarn("Focus failed (element might be hidden/null)", e); }
    }, 50);
}

function prepareReply(doubtIdToReply, originalSender) {
    logInfo(`UI: Preparing reply to doubt ID: ${doubtIdToReply}`);
    if (!doubtIdToReply || !originalSender) { logError("Cannot prepare reply: Invalid ID or sender."); return; }
    if (!replyToDoubtIdInput || !messageRegularInput || !replyingIndicator) { logError("Reply UI elements not found!"); return; }

    replyToDoubtIdInput.value = doubtIdToReply;
    if (isDoubtModeOn) toggleDoubtMode(); // Ensure regular input is visible
    messageRegularInput.value = `@${originalSender} `;
    messageRegularInput.focus();
    replyingIndicator.style.display = 'inline-block';
}

function cancelReplyMode() {
    if (replyToDoubtIdInput?.value) { // Only if replying
        logInfo("UI: Cancelling reply mode.");
        replyToDoubtIdInput.value = '';
        if(replyingIndicator) replyingIndicator.style.display = 'none';
        messageRegularInput?.focus();
    }
}

// --- Filtering ---

function displayTopicFilterUI() {
    const hasTopicFilter = !!currentTopicFilter;
    logInfo(`UI: Updating topic filter display -> '${currentTopicFilter || 'None'}'`);
    if (!topicFilterDisplay || !topicFilterValue || !clearFilterBtn) { logError("Topic filter UI elements missing!"); return; }
    if (hasTopicFilter) topicFilterValue.textContent = currentTopicFilter;
    topicFilterDisplay.style.display = hasTopicFilter ? 'inline' : 'none';
    clearFilterBtn.style.display = hasTopicFilter ? 'inline-block' : 'none';
}

function filterByTopic(topic) {
    if (!topic || typeof topic !== 'string' || topic.trim() === '') { logWarn("Attempted to filter by invalid topic:", topic); return; }
    topic = topic.trim();
    logInfo(`UI: Filtering by topic -> "${topic}"`);
    currentTopicFilter = topic;
    // Force view to 'doubts_only'
    if (currentViewFilter !== 'doubts_only') {
        currentViewFilter = 'doubts_only';
        if (viewFilterBtn) {
            viewFilterBtn.textContent = 'Show Doubts Only';
            viewFilterBtn.classList.remove('view-all');
            viewFilterBtn.classList.add('view-doubts');
        }
        logInfo("UI: Switched view filter state to 'doubts_only' for topic filter.");
    }
    displayTopicFilterUI();
    applyFilters();
}

function clearTopicFilter(reapplyFilters = true) {
    logInfo("UI: Clearing topic filter. Reapply:", reapplyFilters);
    if (currentTopicFilter !== null) {
        currentTopicFilter = null;
        displayTopicFilterUI();
        if (reapplyFilters) applyFilters();
    }
}

// ⭐ applyFilters - Revised with VERY Detailed Logging ⭐
function applyFilters() {
    logInfo(`--- Running applyFilters --- View: '${currentViewFilter}', Topic: '${currentTopicFilter || 'None'}' ---`);
    if (!messageArea) { logError("Cannot apply filters: messageArea not found."); return; }
    const messages = messageArea.querySelectorAll('li'); // Get all direct LI children

    if (!messages || messages.length === 0) {
        logInfo("Filter: No message LIs found to filter.");
        return;
    }

    logDebug(`Filter: Processing ${messages.length} message elements (LI).`);

    messages.forEach((msgLi, index) => {
        let show = true; // Default: show
        msgLi.classList.remove('hidden-by-filter'); // Reset visibility

        const type = msgLi.dataset.messageType;
        const msgTopic = msgLi.dataset.doubtTopic;
        const msgDoubtId = msgLi.dataset.doubtId;

        // --- LOG THE MESSAGE BEING CHECKED ---
        logDebug(` Filter[${index}]: Checking LI | Type='${type || 'N/A'}' | DoubtID='${msgDoubtId || 'N/A'}' | Topic='${msgTopic || 'N/A'}'`);

        // Check 1: Basic validity
        if (!type) {
            logWarn(` Filter[${index}]: HIDING - Missing 'data-message-type'.`);
            show = false;
        }

        // Check 2: View Filter
        if (show && currentViewFilter === 'doubts_only') {
            // ONLY allow DOUBT, REPLY, JOIN, LEAVE
            if (!['DOUBT', 'REPLY', 'JOIN', 'LEAVE'].includes(type)) {
                logDebug(` Filter[${index}]: HIDING ${type} - View filter is 'doubts_only'.`);
                show = false;
            } else {
                logDebug(` Filter[${index}]: Passed 'doubts_only' view filter.`);
            }
        } else if (show) {
             logDebug(` Filter[${index}]: Passed 'all' view filter.`);
        }

        // Check 3: Topic Filter (Only if active, message still visible, and not JOIN/LEAVE)
        if (show && currentTopicFilter && !['JOIN', 'LEAVE'].includes(type)) {
            logDebug(` Filter[${index}]: Applying Topic Filter ('${currentTopicFilter}') to ${type}...`);
            if (type === 'DOUBT') {
                if (msgTopic !== currentTopicFilter) {
                    logDebug(` Filter[${index}]: HIDING DOUBT - Topic mismatch (Msg='${msgTopic || 'None'}').`);
                    show = false;
                } else {
                     logDebug(` Filter[${index}]: Allowing DOUBT - Topic matches.`);
                }
            } else if (type === 'REPLY') {
                // Find the corresponding DOUBT LI *in the DOM* to check its topic
                const originalDoubtLi = messageArea.querySelector(`li[data-message-type="DOUBT"][data-doubt-id="${msgDoubtId}"]`);
                if (!originalDoubtLi) {
                    logDebug(` Filter[${index}]: HIDING REPLY (doubtId: ${msgDoubtId}) - Original doubt LI not found in DOM.`);
                    show = false;
                } else if (originalDoubtLi.dataset.doubtTopic !== currentTopicFilter) {
                    logDebug(` Filter[${index}]: HIDING REPLY (doubtId: ${msgDoubtId}) - Original topic ('${originalDoubtLi.dataset.doubtTopic || 'None'}') mismatch.`);
                    show = false;
                } else {
                     logDebug(` Filter[${index}]: Allowing REPLY - Original doubt topic matches.`);
                }
            } else { // CHAT message
                 logDebug(` Filter[${index}]: HIDING CHAT - Topic filter is active.`);
                 show = false;
            }
        }

        // Apply Final Visibility
        if (show) {
            msgLi.classList.remove('hidden-by-filter');
            logDebug(` Filter[${index}]: FINAL -> SHOWING ${type}`);
        } else {
            msgLi.classList.add('hidden-by-filter');
            logDebug(` Filter[${index}]: FINAL -> HIDING ${type}`);
        }
    });
    logInfo(`--- Filters Applied ---`);
}


// --- Utilities ---
function getAvatarColor(messageSender) {
    if (!messageSender) return '#808080';
    let hash = 0; for (let i = 0; i < messageSender.length; i++) hash = 31 * hash + messageSender.charCodeAt(i);
    return colors[Math.abs(hash % colors.length)];
}

function scrollToBottom() { requestAnimationFrame(() => { messageArea.scrollTop = messageArea.scrollHeight; }); }

// --- Event Listener Setup ---
function setupUIEventListeners() {
    logInfo("Setting up UI event listeners...");
    // Defensive checks for element existence
    if (!usernameForm) { logError("usernameForm not found!"); return; }
    if (!messageForm) { logError("messageForm not found!"); return; }
    if (!doubtModeBtn) { logError("doubtModeBtn not found!"); return; }
    if (!viewFilterBtn) { logError("viewFilterBtn not found!"); return; }
    if (!clearFilterBtn) { logError("clearFilterBtn not found!"); return; }
    if (!cancelReplyBtn) { logError("cancelReplyBtn not found!"); return; }
    if (!messageArea) { logError("messageArea not found!"); return; }

    usernameForm.addEventListener('submit', connect, true);
    messageForm.addEventListener('submit', sendMessage, true);
    doubtModeBtn.addEventListener('click', toggleDoubtMode);
    viewFilterBtn.addEventListener('click', toggleViewFilter);
    clearFilterBtn.addEventListener('click', () => clearTopicFilter(true));
    cancelReplyBtn.addEventListener('click', cancelReplyMode);

    // Delegated listener for clicking topics inside messages
    messageArea.addEventListener('click', function(event) {
        if (event.target && event.target.classList.contains('doubt-topic-display')) {
            const topic = event.target.dataset.topicValue;
            logInfo(`UI: Topic clicked in message -> "${topic}"`);
            filterByTopic(topic); // Filter by this topic
            filterByTopic(topic); // Filter by this topic
        }
        // 'Answer' button clicks are handled by direct onclick in onMessageReceived
    });
    logInfo("UI event listeners setup complete.");
}

// --- Initial Setup ---
if (usernameForm) {
    usernameForm.addEventListener('submit', connect, true);
} else {
    logError("Cannot add initial listener: usernameForm not found!");
}
// Other listeners are set up in onConnected()