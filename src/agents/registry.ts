/**
 * Agent Registry Service
 * Handles agent registration, discovery, and lifecycle management
 */

import { v4 as uuidv4 } from 'uuid';
import type { ICoordinationStorage } from '../storage/index.js';
import type {
  AgentInfo,
  AgentRegistrationOptions,
  AgentDiscoveryOptions,
  AgentRegisterResult,
  AgentDiscoverResult,
} from '../types.js';

/**
 * Agent Registry Service
 */
export class AgentRegistry {
  private storage: ICoordinationStorage;

  constructor(storage: ICoordinationStorage) {
    this.storage = storage;
  }

  /**
   * Register a new agent
   */
  async register(options: AgentRegistrationOptions): Promise<AgentRegisterResult> {
    const now = Date.now();

    // Check if agent already exists
    const existing = await this.storage.getAgent(options.agentId);
    if (existing) {
      // Update existing agent
      const updated: AgentInfo = {
        ...existing,
        capabilities: options.capabilities,
        metadata: { ...existing.metadata, ...options.metadata },
        lastSeen: now,
        status: 'active',
      };
      await this.storage.registerAgent(updated);

      return {
        registered: true,
        assignedId: updated.id,
        timestamp: now,
      };
    }

    // Create new agent
    const agent: AgentInfo = {
      id: options.agentId,
      capabilities: options.capabilities,
      metadata: {
        role: options.metadata?.role,
        model: options.metadata?.model,
        specialization: options.metadata?.specialization,
        version: options.metadata?.version,
        ...options.metadata,
      },
      registeredAt: now,
      lastSeen: now,
      status: 'active',
    };

    await this.storage.registerAgent(agent);

    return {
      registered: true,
      assignedId: agent.id,
      timestamp: now,
    };
  }

  /**
   * Unregister an agent
   */
  async unregister(agentId: string): Promise<boolean> {
    return await this.storage.removeAgent(agentId);
  }

  /**
   * Get agent information
   */
  async getAgent(agentId: string): Promise<AgentInfo | null> {
    return await this.storage.getAgent(agentId);
  }

  /**
   * Discover agents based on criteria
   */
  async discover(options: AgentDiscoveryOptions = {}): Promise<AgentDiscoverResult> {
    let agents: AgentInfo[];

    if (options.capability) {
      // Find agents with specific capability
      agents = await this.storage.findAgentsByCapability(options.capability);
    } else {
      // Get all agents
      agents = await this.storage.getAllAgents();
    }

    // Filter by status if specified
    if (options.status) {
      agents = agents.filter(agent => agent.status === options.status);
    }

    // Apply limit
    const limited = options.limit ? agents.slice(0, options.limit) : agents;

    return {
      agents: limited,
      total: agents.length,
    };
  }

  /**
   * Update agent heartbeat
   */
  async heartbeat(agentId: string): Promise<void> {
    await this.storage.updateAgentHeartbeat(agentId);
  }

  /**
   * Update agent status
   */
  async setStatus(agentId: string, status: AgentInfo['status']): Promise<void> {
    await this.storage.updateAgentStatus(agentId, status);
  }

  /**
   * Get all registered agents
   */
  async getAllAgents(): Promise<AgentInfo[]> {
    return await this.storage.getAllAgents();
  }

  /**
   * Find agents by multiple capabilities (all must match)
   */
  async findByCapabilities(capabilities: string[]): Promise<AgentInfo[]> {
    if (capabilities.length === 0) {
      return await this.storage.getAllAgents();
    }

    const allAgents = await this.storage.getAllAgents();

    return allAgents.filter(agent =>
      capabilities.every(cap => agent.capabilities.includes(cap))
    );
  }

  /**
   * Find agents by any of the given capabilities
   */
  async findByAnyCapability(capabilities: string[]): Promise<AgentInfo[]> {
    if (capabilities.length === 0) {
      return await this.storage.getAllAgents();
    }

    const allAgents = await this.storage.getAllAgents();

    return allAgents.filter(agent =>
      capabilities.some(cap => agent.capabilities.includes(cap))
    );
  }

  /**
   * Get agents by role
   */
  async getByRole(role: string): Promise<AgentInfo[]> {
    const allAgents = await this.storage.getAllAgents();
    return allAgents.filter(agent => agent.metadata.role === role);
  }

  /**
   * Check for stale agents (haven't sent heartbeat recently)
   */
  async getStaleAgents(timeoutMs: number): Promise<AgentInfo[]> {
    const allAgents = await this.storage.getAllAgents();
    const now = Date.now();

    return allAgents.filter(agent =>
      now - agent.lastSeen > timeoutMs
    );
  }

  /**
   * Mark stale agents as offline
   */
  async markStaleAgentsOffline(timeoutMs: number): Promise<AgentInfo[]> {
    const staleAgents = await this.getStaleAgents(timeoutMs);

    for (const agent of staleAgents) {
      await this.storage.updateAgentStatus(agent.id, 'offline');
    }

    return staleAgents;
  }
}
