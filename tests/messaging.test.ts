/**
 * Messaging Tests
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { InMemoryStorage } from '../src/storage/index.js';
import { MessageRouter } from '../src/messaging/router.js';
import { MessagePriority } from '../src/types.js';

describe('Message Router', () => {
  let storage: InMemoryStorage;
  let router: MessageRouter;

  beforeEach(async () => {
    storage = new InMemoryStorage();
    await storage.initialize();
    router = new MessageRouter(storage);
  });

  describe('send', () => {
    it('should send a message from one agent to another', async () => {
      const result = await router.send({
        from: 'agent-a',
        to: 'agent-b',
        message: { text: 'Hello!' },
      });

      expect(result.queued).toBe(true);
      expect(result.messageId).toBeTruthy();
    });

    it('should set message priority', async () => {
      const result = await router.send({
        from: 'agent-a',
        to: 'agent-b',
        message: { text: 'Urgent!' },
        priority: MessagePriority.HIGH,
      });

      const message = await router.getMessage(result.messageId);
      expect(message?.priority).toBe(MessagePriority.HIGH);
    });

    it('should support conversation threading', async () => {
      const result = await router.send({
        from: 'agent-a',
        to: 'agent-b',
        message: { text: 'Reply' },
        conversationId: 'conv-123',
      });

      const message = await router.getMessage(result.messageId);
      expect(message?.conversationId).toBe('conv-123');
    });

    it('should support reply-to', async () => {
      const original = await router.send({
        from: 'agent-a',
        to: 'agent-b',
        message: { text: 'Original' },
      });

      const reply = await router.send({
        from: 'agent-b',
        to: 'agent-a',
        message: { text: 'Reply' },
        replyTo: original.messageId,
      });

      const replyMessage = await router.getMessage(reply.messageId);
      expect(replyMessage?.replyTo).toBe(original.messageId);
    });
  });

  describe('receive', () => {
    beforeEach(async () => {
      await router.send({
        from: 'agent-a',
        to: 'agent-b',
        message: { text: 'Message 1' },
      });
      await router.send({
        from: 'agent-c',
        to: 'agent-b',
        message: { text: 'Message 2' },
      });
      await router.send({
        from: 'agent-a',
        to: 'agent-c',
        message: { text: 'Not for agent-b' },
      });
    });

    it('should receive messages for an agent', async () => {
      const result = await router.receive({ agentId: 'agent-b' });

      expect(result.total).toBe(2);
    });

    it('should limit number of messages', async () => {
      const result = await router.receive({ agentId: 'agent-b', limit: 1 });

      expect(result.total).toBe(1);
    });

    it('should mark messages as delivered', async () => {
      await router.receive({ agentId: 'agent-b' });

      const result = await router.receive({
        agentId: 'agent-b',
        includeDelivered: false,
      });

      expect(result.total).toBe(0);
    });
  });

  describe('broadcast', () => {
    it('should send message to multiple recipients', async () => {
      const result = await router.broadcast(
        'agent-a',
        { text: 'Broadcast!' },
        ['agent-b', 'agent-c', 'agent-d']
      );

      expect(result).toHaveLength(3);
    });
  });

  describe('publish/subscribe', () => {
    it('should deliver published messages to subscribers', async () => {
      router.subscribe('agent-b', 'news');
      router.subscribe('agent-c', 'news');

      const result = await router.publish(
        'agent-a',
        'news',
        { text: 'Breaking news!' }
      );

      expect(result).toHaveLength(2);
    });

    it('should not deliver to publisher', async () => {
      router.subscribe('agent-a', 'news');

      const result = await router.publish(
        'agent-a',
        'news',
        { text: 'News from A' }
      );

      expect(result).toHaveLength(0);
    });

    it('should handle unsubscribe', async () => {
      router.subscribe('agent-b', 'news');
      router.subscribe('agent-c', 'news');

      router.unsubscribe('agent-b', 'news');

      const result = await router.publish(
        'agent-a',
        'news',
        { text: 'News' }
      );

      expect(result).toHaveLength(1);
    });
  });
});
