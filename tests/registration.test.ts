/**
 * Agent Registration Tests
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { InMemoryStorage } from '../src/storage/index.js';
import { AgentRegistry } from '../src/agents/registry.js';
import { CapabilityMatcher } from '../src/agents/capabilities.js';

describe('Agent Registry', () => {
  let storage: InMemoryStorage;
  let registry: AgentRegistry;
  let matcher: CapabilityMatcher;

  beforeEach(async () => {
    storage = new InMemoryStorage();
    await storage.initialize();
    registry = new AgentRegistry(storage);
    matcher = new CapabilityMatcher(registry);
  });

  describe('register', () => {
    it('should register a new agent', async () => {
      const result = await registry.register({
        agentId: 'test-agent',
        capabilities: ['test'],
        metadata: { role: 'tester' },
      });

      expect(result.registered).toBe(true);
      expect(result.assignedId).toBe('test-agent');
    });

    it('should update existing agent', async () => {
      await registry.register({
        agentId: 'test-agent',
        capabilities: ['test'],
      });

      const result = await registry.register({
        agentId: 'test-agent',
        capabilities: ['test', 'test2'],
      });

      expect(result.registered).toBe(true);

      const agent = await registry.getAgent('test-agent');
      expect(agent?.capabilities).toContain('test2');
    });

    it('should set agent status to active', async () => {
      await registry.register({
        agentId: 'test-agent',
        capabilities: ['test'],
      });

      const agent = await registry.getAgent('test-agent');
      expect(agent?.status).toBe('active');
    });
  });

  describe('discover', () => {
    beforeEach(async () => {
      await registry.register({
        agentId: 'agent-1',
        capabilities: ['coding', 'testing'],
        metadata: { role: 'developer' },
      });
      await registry.register({
        agentId: 'agent-2',
        capabilities: ['research', 'analysis'],
        metadata: { role: 'researcher' },
      });
      await registry.register({
        agentId: 'agent-3',
        capabilities: ['coding', 'review'],
        metadata: { role: 'senior-developer' },
      });
    });

    it('should find all agents', async () => {
      const result = await registry.discover();
      expect(result.total).toBe(3);
    });

    it('should filter by capability', async () => {
      const result = await registry.discover({ capability: 'coding' });
      expect(result.agents).toHaveLength(2);
      expect(result.agents.every(a => a.capabilities.includes('coding'))).toBe(true);
    });

    it('should filter by status', async () => {
      await registry.setStatus('agent-1', 'idle');

      const result = await registry.discover({ status: 'idle' });
      expect(result.agents).toHaveLength(1);
      expect(result.agents[0].id).toBe('agent-1');
    });

    it('should limit results', async () => {
      const result = await registry.discover({ limit: 2 });
      expect(result.agents).toHaveLength(2);
      expect(result.total).toBe(3);
    });
  });

  describe('heartbeat', () => {
    it('should update last seen time', async () => {
      await registry.register({
        agentId: 'test-agent',
        capabilities: ['test'],
      });

      const agent1 = await registry.getAgent('test-agent');
      const firstSeen = agent1!.lastSeen;

      await new Promise(resolve => setTimeout(resolve, 10));
      await registry.heartbeat('test-agent');

      const agent2 = await registry.getAgent('test-agent');
      expect(agent2!.lastSeen).toBeGreaterThan(firstSeen);
    });
  });
});

describe('Capability Matcher', () => {
  let storage: InMemoryStorage;
  let registry: AgentRegistry;
  let matcher: CapabilityMatcher;

  beforeEach(async () => {
    storage = new InMemoryStorage();
    await storage.initialize();
    registry = new AgentRegistry(storage);
    matcher = new CapabilityMatcher(registry);

    await registry.register({
      agentId: 'full-stack',
      capabilities: ['coding', 'testing', 'deployment'],
    });
    await registry.register({
      agentId: 'backend',
      capabilities: ['coding', 'database'],
    });
    await registry.register({
      agentId: 'tester',
      capabilities: ['testing'],
    });
  });

  describe('findMatches', () => {
    it('should find agents matching all capabilities when requireAll is true', async () => {
      const matches = await matcher.findMatches(['coding', 'testing'], {
        requireAll: true,
      });

      expect(matches).toHaveLength(1);
      expect(matches[0].agent.id).toBe('full-stack');
    });

    it('should find agents matching any capability when requireAll is false', async () => {
      const matches = await matcher.findMatches(['coding'], {});

      expect(matches.length).toBeGreaterThan(0);
      expect(matches.every(m => m.matchedCapabilities.includes('coding'))).toBe(true);
    });

    it('should calculate correct match scores', async () => {
      const matches = await matcher.findMatches(['coding', 'testing', 'deployment'], {});

      const fullStackMatch = matches.find(m => m.agent.id === 'full-stack');
      expect(fullStackMatch?.score).toBe(1);
    });
  });

  describe('getAllCapabilities', () => {
    it('should return all unique capabilities', async () => {
      const caps = await matcher.getAllCapabilities();

      expect(caps).toContain('coding');
      expect(caps).toContain('testing');
      expect(caps).toContain('deployment');
      expect(caps).toContain('database');
    });
  });
});
