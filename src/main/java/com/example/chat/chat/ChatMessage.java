package com.example.chat.chat; // <<< Adjust package if needed

// Import the required annotation
import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.*;
import java.util.UUID;

@ToString
@Getter
@Setter
@AllArgsConstructor
@NoArgsConstructor
@Builder
public class ChatMessage {

    private MessageType type;
    private String content;
    private String sender;

    // --- Add annotation to explicitly map JSON field "isDoubt" ---
    @JsonProperty("isDoubt")
    private boolean isDoubt = false;
    // --------------------------------------------------------------

    private String doubtTopic;
    private String doubtId; // Unique ID for the doubt thread

    // You might want to add @JsonProperty("isReply") here too for consistency,
    // although it might not be necessary if isReply wasn't causing issues.
    @JsonProperty("isReply") // Added for safety/consistency
    private boolean isReply = false;

    private String replyToId; // ID of the original doubt message being replied to

}