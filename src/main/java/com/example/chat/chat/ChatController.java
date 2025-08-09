package com.example.chat.chat; // <<< Adjust package if needed

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.messaging.handler.annotation.SendTo;
import org.springframework.messaging.simp.SimpMessageHeaderAccessor;
import org.springframework.stereotype.Controller;
import java.util.UUID;

@Controller
public class ChatController {

    private static final Logger log = LoggerFactory.getLogger(ChatController.class);

    @MessageMapping("/chat.sendMessage")
    @SendTo("/topic/public")
    public ChatMessage sendMessage(@Payload ChatMessage incomingMessage) {
        // Log the raw incoming message FOR DEBUGGING
        log.info("BACKEND: Received raw message payload: {}", incomingMessage);

        // Create a new message object or modify incoming one carefully
        // This prevents accidental modification of original flags if reused
        ChatMessage messageToSend = new ChatMessage();
        messageToSend.setSender(incomingMessage.getSender());
        messageToSend.setContent(incomingMessage.getContent());

        // --- Determine Type and Set Fields ---
        if (incomingMessage.isReply() && incomingMessage.getReplyToId() != null && !incomingMessage.getReplyToId().isEmpty()) {
            log.info("BACKEND: Processing as REPLY to doubtId: {}", incomingMessage.getReplyToId());
            messageToSend.setType(MessageType.REPLY);
            messageToSend.setReplyToId(incomingMessage.getReplyToId());
            messageToSend.setDoubtId(incomingMessage.getReplyToId()); // Link thread
            // Ensure other flags are false/null
            messageToSend.setDoubt(false);
            messageToSend.setDoubtTopic(null);
            messageToSend.setReply(true); // Keep the reply flag true for clarity if needed downstream

        } else if (incomingMessage.isDoubt()) {
            log.info("BACKEND: Processing as new DOUBT. Provided Topic: '{}'", incomingMessage.getDoubtTopic());
            messageToSend.setType(MessageType.DOUBT);
            messageToSend.setDoubtId(UUID.randomUUID().toString()); // Generate new unique ID
            messageToSend.setDoubtTopic(incomingMessage.getDoubtTopic()); // Use provided topic
            // Ensure other flags are false/null
            messageToSend.setReply(false);
            messageToSend.setReplyToId(null);
            messageToSend.setDoubt(true); // Keep the doubt flag true

        } else {
            log.info("BACKEND: Processing as standard CHAT message.");
            messageToSend.setType(MessageType.CHAT);
            // Ensure doubt/reply specific fields are null/false
            messageToSend.setDoubt(false);
            messageToSend.setReply(false);
            messageToSend.setDoubtTopic(null);
            messageToSend.setReplyToId(null);
            messageToSend.setDoubtId(null);
        }

        log.info("BACKEND: Broadcasting processed message: {}", messageToSend);
        return messageToSend; // Return the correctly processed message
    }

    @MessageMapping("/chat.addUser")
    @SendTo("/topic/public")
    public ChatMessage addUser(@Payload ChatMessage chatMessage, SimpMessageHeaderAccessor headerAccessor) {
        String username = chatMessage.getSender();
        if (username == null || username.trim().isEmpty()) {
            log.warn("BACKEND: Attempt to add user with empty username.");
            // Optionally return null or an error message, though STOMP might handle this
            return null; // Don't broadcast invalid user join
        }
        log.info("BACKEND: User connecting: {}", username);
        headerAccessor.getSessionAttributes().put("username", username);

        // Prepare JOIN message FOR BROADCAST (don't send original payload directly)
        ChatMessage joinMessage = ChatMessage.builder()
                .type(MessageType.JOIN)
                .sender(username)
                // Ensure other fields are null/false explicitly
                .content(null)
                .isDoubt(false)
                .isReply(false)
                .doubtId(null)
                .replyToId(null)
                .doubtTopic(null)
                .build();

        log.info("BACKEND: Broadcasting JOIN message: {}", joinMessage);
        return joinMessage;
    }

    // It's good practice to handle disconnects
    // (WebSocketEventListener already handles this if using that separate file)
}