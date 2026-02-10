/**
 * In-memory storage implementation for Multi-Agent Coordination Bus
 */

import { v4 as uuidv4 } from 'uuid';
import type {
  AgentInfo,
  Message,
  Task,
  VoteProposal,
  StateEntry,
  ICoordinationStorage,
  MessagePriority,
  TaskStatus,
} from './index.js';

// Import enums as values, not types
import { MessagePriority as MessagePriorityEnum, TaskStatus as TaskStatusEnum } from '../types.js';

/**
 * In-memory storage implementation
 */
export class InMemoryStorage implements ICoordinationStorage {
  private agents: Map<string, AgentInfo>;
  private messages: Map<string, Message>;
  private tasks: Map<string, Task>;
  private votes: Map<string, VoteProposal>;
  private state: Map<string, StateEntry>;
  private agentMessages: Map<string, Set<string>>; // agentId -> messageIds
  private agentTasks: Map<string, Set<string>>; // agentId -> taskIds
  private initialized: boolean;

  constructor() {
    this.agents = new Map();
    this.messages = new Map();
    this.tasks = new Map();
    this.votes = new Map();
    this.state = new Map();
    this.agentMessages = new Map();
    this.agentTasks = new Map();
    this.initialized = false;
  }

  async initialize(): Promise<void> {
    if (this.initialized) {
      return;
    }
    this.initialized = true;
  }

  async close(): Promise<void> {
    this.agents.clear();
    this.messages.clear();
    this.tasks.clear();
    this.votes.clear();
    this.state.clear();
    this.agentMessages.clear();
    this.agentTasks.clear();
    this.initialized = false;
  }

  // Agent Registry
  async registerAgent(agent: AgentInfo): Promise<void> {
    this.agents.set(agent.id, agent);
  }

  async getAgent(agentId: string): Promise<AgentInfo | null> {
    return this.agents.get(agentId) || null;
  }

  async getAllAgents(): Promise<AgentInfo[]> {
    return Array.from(this.agents.values());
  }

  async findAgentsByCapability(capability: string): Promise<AgentInfo[]> {
    return Array.from(this.agents.values()).filter(agent =>
      agent.capabilities.includes(capability)
    );
  }

  async updateAgentStatus(agentId: string, status: AgentInfo['status']): Promise<void> {
    const agent = this.agents.get(agentId);
    if (agent) {
      agent.status = status;
      agent.lastSeen = Date.now();
    }
  }

  async updateAgentHeartbeat(agentId: string): Promise<void> {
    const agent = this.agents.get(agentId);
    if (agent) {
      agent.lastSeen = Date.now();
    }
  }

  async removeAgent(agentId: string): Promise<boolean> {
    return this.agents.delete(agentId);
  }

  // Messaging
  async storeMessage(message: Message): Promise<void> {
    this.messages.set(message.id, message);

    // Index by recipient
    if (!this.agentMessages.has(message.to)) {
      this.agentMessages.set(message.to, new Set());
    }
    this.agentMessages.get(message.to)!.add(message.id);
  }

  async getMessagesForAgent(agentId: string, limit?: number): Promise<Message[]> {
    const messageIds = this.agentMessages.get(agentId);
    if (!messageIds) {
      return [];
    }

    const messages = Array.from(messageIds)
      .map(id => this.messages.get(id))
      .filter((m): m is Message => m !== undefined)
      .sort((a, b) => b.timestamp - a.timestamp);

    return limit ? messages.slice(0, limit) : messages;
  }

  async getMessage(messageId: string): Promise<Message | null> {
    return this.messages.get(messageId) || null;
  }

  async markMessageDelivered(messageId: string): Promise<void> {
    const message = this.messages.get(messageId);
    if (message) {
      message.delivered = true;
    }
  }

  async markMessageRead(messageId: string): Promise<void> {
    const message = this.messages.get(messageId);
    if (message) {
      message.read = true;
    }
  }

  async deleteMessage(messageId: string): Promise<boolean> {
    const message = this.messages.get(messageId);
    if (!message) {
      return false;
    }

    // Remove from index
    const agentMessages = this.agentMessages.get(message.to);
    if (agentMessages) {
      agentMessages.delete(messageId);
    }

    return this.messages.delete(messageId);
  }

  // Tasks
  async createTask(task: Task): Promise<void> {
    this.tasks.set(task.id, task);
  }

  async getTask(taskId: string): Promise<Task | null> {
    return this.tasks.get(taskId) || null;
  }

  async getAllTasks(): Promise<Task[]> {
    return Array.from(this.tasks.values());
  }

  async getTasksByStatus(status: TaskStatus): Promise<Task[]> {
    return Array.from(this.tasks.values()).filter(task => task.status === status);
  }

  async getTasksForAgent(agentId: string): Promise<Task[]> {
    return Array.from(this.tasks.values()).filter(task => task.assignedTo === agentId);
  }

  async findPendingTasksByCapabilities(capabilities: string[]): Promise<Task[]> {
    return Array.from(this.tasks.values())
      .filter(task =>
        task.status === TaskStatusEnum.PENDING &&
        task.requiredCapabilities.some((cap: string) => capabilities.includes(cap))
      )
      .sort((a, b) => {
        // Sort by priority
        const priorityOrder: Record<MessagePriority, number> = {
          [MessagePriorityEnum.HIGH]: 0,
          [MessagePriorityEnum.NORMAL]: 1,
          [MessagePriorityEnum.LOW]: 2,
        };
        const priorityDiff = priorityOrder[a.priority] - priorityOrder[b.priority];
        if (priorityDiff !== 0) return priorityDiff;
        // Then by creation time (older first)
        return a.createdAt - b.createdAt;
      });
  }

  async updateTaskStatus(taskId: string, status: TaskStatus): Promise<void> {
    const task = this.tasks.get(taskId);
    if (task) {
      task.status = status;
    }
  }

  async assignTask(taskId: string, agentId: string): Promise<void> {
    const task = this.tasks.get(taskId);
    if (task) {
      task.assignedTo = agentId;
      task.status = TaskStatusEnum.CLAIMED;
      task.claimedAt = Date.now();

      // Index by agent
      if (!this.agentTasks.has(agentId)) {
        this.agentTasks.set(agentId, new Set());
      }
      this.agentTasks.get(agentId)!.add(taskId);
    }
  }

  async completeTask(taskId: string, result?: unknown, error?: string): Promise<void> {
    const task = this.tasks.get(taskId);
    if (task) {
      task.status = error ? TaskStatusEnum.FAILED : TaskStatusEnum.COMPLETED;
      task.result = result;
      task.error = error;
      task.completedAt = Date.now();
    }
  }

  async deleteTask(taskId: string): Promise<boolean> {
    const task = this.tasks.get(taskId);
    if (!task) {
      return false;
    }

    // Remove from agent index
    if (task.assignedTo) {
      const agentTasks = this.agentTasks.get(task.assignedTo);
      if (agentTasks) {
        agentTasks.delete(taskId);
      }
    }

    return this.tasks.delete(taskId);
  }

  // Consensus/Voting
  async createVote(proposal: VoteProposal): Promise<void> {
    this.votes.set(proposal.id, proposal);
  }

  async getVote(voteId: string): Promise<VoteProposal | null> {
    return this.votes.get(voteId) || null;
  }

  async getAllVotes(): Promise<VoteProposal[]> {
    return Array.from(this.votes.values());
  }

  async castVote(voteId: string, agentId: string, choice: string): Promise<void> {
    const proposal = this.votes.get(voteId);
    if (proposal) {
      proposal.votes.set(agentId, choice);
    }
  }

  async getVoteCount(voteId: string): Promise<Map<string, number>> {
    const proposal = this.votes.get(voteId);
    if (!proposal) {
      return new Map();
    }

    const counts = new Map<string, number>();
    for (const choice of proposal.votes.values()) {
      counts.set(choice, (counts.get(choice) || 0) + 1);
    }
    return counts;
  }

  async completeVote(voteId: string): Promise<void> {
    const proposal = this.votes.get(voteId);
    if (proposal) {
      proposal.status = 'completed';
      proposal.completedAt = Date.now();
    }
  }

  // Shared State
  async setState(entry: StateEntry): Promise<void> {
    this.state.set(entry.key, entry);
  }

  async getState(key: string): Promise<StateEntry | null> {
    return this.state.get(key) || null;
  }

  async getStateVersion(key: string, version: number): Promise<StateEntry | null> {
    const entry = this.state.get(key);
    if (entry && entry.version === version) {
      return entry;
    }
    return null;
  }

  async updateState(key: string, value: unknown, createdBy: string): Promise<StateEntry | null> {
    const existing = this.state.get(key);
    const entry: StateEntry = {
      key,
      value,
      version: existing ? existing.version + 1 : 1,
      createdAt: existing ? existing.createdAt : Date.now(),
      updatedAt: Date.now(),
      createdBy,
      watchers: existing?.watchers || [],
    };
    this.state.set(key, entry);
    return entry;
  }

  async deleteState(key: string): Promise<boolean> {
    return this.state.delete(key);
  }

  async addStateWatcher(key: string, agentId: string): Promise<void> {
    const entry = this.state.get(key);
    if (entry) {
      if (!entry.watchers.includes(agentId)) {
        entry.watchers.push(agentId);
      }
    } else {
      // Create placeholder entry with watcher
      this.state.set(key, {
        key,
        value: null,
        version: 0,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        createdBy: 'system',
        watchers: [agentId],
      });
    }
  }

  async removeStateWatcher(key: string, agentId: string): Promise<void> {
    const entry = this.state.get(key);
    if (entry) {
      entry.watchers = entry.watchers.filter(id => id !== agentId);
    }
  }

  async getStateWatchers(key: string): Promise<string[]> {
    const entry = this.state.get(key);
    return entry?.watchers || [];
  }

  async getAllStateKeys(): Promise<string[]> {
    return Array.from(this.state.keys());
  }

  // Cleanup
  async cleanupExpiredEntries(): Promise<void> {
    // In-memory storage doesn't expire entries automatically
    // This is a no-op for the basic implementation
    // Could be enhanced with TTL tracking
  }
}
