/**
 * Message Routing Service
 * Handles message routing between agents
 */

import { v4 as uuidv4 } from 'uuid';
import type { ICoordinationStorage } from '../storage/index.js';
import type {
  Message,
  SendMessageOptions,
  ReceiveMessagesOptions,
  SendMessageResult,
  ReceiveMessagesResult,
} from '../types.js';

// Import enum as value
import { MessagePriority as MessagePriorityEnum } from '../types.js';

// Re-export as type for backward compatibility
export type { MessagePriority } from '../types.js';

/**
 * Message Routing Service
 */
export class MessageRouter {
  private storage: ICoordinationStorage;
  private broadcastSubscribers: Map<string, Set<string>>; // topic -> agentIds

  constructor(storage: ICoordinationStorage) {
    this.storage = storage;
    this.broadcastSubscribers = new Map();
  }

  /**
   * Send a message from one agent to another
   */
  async send(options: SendMessageOptions): Promise<SendMessageResult> {
    const now = Date.now();
    const messageId = uuidv4();

    const message: Message = {
      id: messageId,
      from: options.from,
      to: options.to,
      message: options.message,
      priority: options.priority || MessagePriorityEnum.NORMAL,
      conversationId: options.conversationId,
      replyTo: options.replyTo,
      timestamp: now,
      delivered: false,
      read: false,
      metadata: options.metadata,
    };

    await this.storage.storeMessage(message);

    return {
      messageId,
      timestamp: now,
      queued: true,
    };
  }

  /**
   * Send a broadcast message to multiple agents
   */
  async broadcast(
    from: string,
    message: unknown,
    recipientIds: string[],
    options?: {
      priority?: 'low' | 'normal' | 'high';
      conversationId?: string;
      metadata?: Record<string, unknown>;
    }
  ): Promise<SendMessageResult[]> {
    const results: SendMessageResult[] = [];

    for (const to of recipientIds) {
      const result = await this.send({
        from,
        to,
        message,
        priority: options?.priority,
        conversationId: options?.conversationId,
        metadata: options?.metadata,
      });
      results.push(result);
    }

    return results;
  }

  /**
   * Receive messages for an agent
   */
  async receive(options: ReceiveMessagesOptions): Promise<ReceiveMessagesResult> {
    const messages = await this.storage.getMessagesForAgent(
      options.agentId,
      options.limit
    );

    // Filter by delivery/read status if needed
    let filtered = messages;
    if (!options.includeDelivered) {
      filtered = filtered.filter(m => !m.delivered);
    }
    if (!options.includeRead) {
      filtered = filtered.filter(m => !m.read);
    }

    // Mark as delivered
    for (const message of filtered) {
      if (!message.delivered) {
        await this.storage.markMessageDelivered(message.id);
      }
    }

    return {
      messages: filtered,
      total: filtered.length,
    };
  }

  /**
   * Get a specific message
   */
  async getMessage(messageId: string): Promise<Message | null> {
    return await this.storage.getMessage(messageId);
  }

  /**
   * Mark a message as read
   */
  async markRead(messageId: string): Promise<void> {
    await this.storage.markMessageRead(messageId);
  }

  /**
   * Delete a message
   */
  async deleteMessage(messageId: string): Promise<boolean> {
    return await this.storage.deleteMessage(messageId);
  }

  /**
   * Get conversation history
   */
  async getConversation(conversationId: string, limit?: number): Promise<Message[]> {
    const allAgents = await this.storage.getAllAgents();
    const allMessages: Message[] = [];

    for (const agent of allAgents) {
      const messages = await this.storage.getMessagesForAgent(agent.id, limit);
      allMessages.push(...messages.filter(m => m.conversationId === conversationId));
    }

    // Sort by timestamp
    allMessages.sort((a, b) => a.timestamp - b.timestamp);

    return limit ? allMessages.slice(0, limit) : allMessages;
  }

  /**
   * Subscribe to broadcast topics
   */
  subscribe(agentId: string, topic: string): void {
    if (!this.broadcastSubscribers.has(topic)) {
      this.broadcastSubscribers.set(topic, new Set());
    }
    this.broadcastSubscribers.get(topic)!.add(agentId);
  }

  /**
   * Unsubscribe from broadcast topics
   */
  unsubscribe(agentId: string, topic?: string): void {
    if (topic) {
      const subscribers = this.broadcastSubscribers.get(topic);
      if (subscribers) {
        subscribers.delete(agentId);
        if (subscribers.size === 0) {
          this.broadcastSubscribers.delete(topic);
        }
      }
    } else {
      // Unsubscribe from all topics
      for (const [t, subscribers] of this.broadcastSubscribers.entries()) {
        subscribers.delete(agentId);
        if (subscribers.size === 0) {
          this.broadcastSubscribers.delete(t);
        }
      }
    }
  }

  /**
   * Publish a message to a topic (broadcast to all subscribers)
   */
  async publish(
    from: string,
    topic: string,
    message: unknown,
    options?: {
      priority?: 'low' | 'normal' | 'high';
      metadata?: Record<string, unknown>;
    }
  ): Promise<SendMessageResult[]> {
    const subscribers = this.broadcastSubscribers.get(topic);
    if (!subscribers || subscribers.size === 0) {
      return [];
    }

    const recipientIds = Array.from(subscribers).filter(id => id !== from);
    return await this.broadcast(from, message, recipientIds, {
      ...options,
      conversationId: topic, // Use topic as conversation ID
    });
  }

  /**
   * Get message statistics for an agent
   */
  async getMessageStats(agentId: string): Promise<{
    total: number;
    unread: number;
    delivered: number;
    byPriority: Record<string, number>;
  }> {
    const messages = await this.storage.getMessagesForAgent(agentId);

    const stats = {
      total: messages.length,
      unread: messages.filter(m => !m.read).length,
      delivered: messages.filter(m => m.delivered).length,
      byPriority: {} as Record<string, number>,
    };

    for (const message of messages) {
      const priority = message.priority;
      stats.byPriority[priority] = (stats.byPriority[priority] || 0) + 1;
    }

    return stats;
  }

  /**
   * Clear all messages for an agent
   */
  async clearMessages(agentId: string): Promise<number> {
    const messages = await this.storage.getMessagesForAgent(agentId);
    let deleted = 0;

    for (const message of messages) {
      if (await this.storage.deleteMessage(message.id)) {
        deleted++;
      }
    }

    return deleted;
  }
}
