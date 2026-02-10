/**
 * Storage abstraction layer for Multi-Agent Coordination Bus
 * Supports both in-memory and Redis backends
 */

import type {
  AgentInfo,
  Message,
  Task,
  VoteProposal,
  StateEntry,
  MessagePriority,
  TaskStatus,
} from '../types.js';

// Re-export types for use by storage implementations
export type { AgentInfo, Message, Task, VoteProposal, StateEntry, MessagePriority, TaskStatus } from '../types.js';

/**
 * Storage interface for all coordination operations
 */
export interface ICoordinationStorage {
  // Lifecycle
  initialize(): Promise<void>;
  close(): Promise<void>;

  // Agent Registry
  registerAgent(agent: AgentInfo): Promise<void>;
  getAgent(agentId: string): Promise<AgentInfo | null>;
  getAllAgents(): Promise<AgentInfo[]>;
  findAgentsByCapability(capability: string): Promise<AgentInfo[]>;
  updateAgentStatus(agentId: string, status: AgentInfo['status']): Promise<void>;
  updateAgentHeartbeat(agentId: string): Promise<void>;
  removeAgent(agentId: string): Promise<boolean>;

  // Messaging
  storeMessage(message: Message): Promise<void>;
  getMessagesForAgent(agentId: string, limit?: number): Promise<Message[]>;
  getMessage(messageId: string): Promise<Message | null>;
  markMessageDelivered(messageId: string): Promise<void>;
  markMessageRead(messageId: string): Promise<void>;
  deleteMessage(messageId: string): Promise<boolean>;

  // Tasks
  createTask(task: Task): Promise<void>;
  getTask(taskId: string): Promise<Task | null>;
  getAllTasks(): Promise<Task[]>;
  getTasksByStatus(status: TaskStatus): Promise<Task[]>;
  getTasksForAgent(agentId: string): Promise<Task[]>;
  findPendingTasksByCapabilities(capabilities: string[]): Promise<Task[]>;
  updateTaskStatus(taskId: string, status: TaskStatus): Promise<void>;
  assignTask(taskId: string, agentId: string): Promise<void>;
  completeTask(taskId: string, result?: unknown, error?: string): Promise<void>;
  deleteTask(taskId: string): Promise<boolean>;

  // Consensus/Voting
  createVote(proposal: VoteProposal): Promise<void>;
  getVote(voteId: string): Promise<VoteProposal | null>;
  getAllVotes(): Promise<VoteProposal[]>;
  castVote(voteId: string, agentId: string, choice: string): Promise<void>;
  getVoteCount(voteId: string): Promise<Map<string, number>>;
  completeVote(voteId: string): Promise<void>;

  // Shared State
  setState(entry: StateEntry): Promise<void>;
  getState(key: string): Promise<StateEntry | null>;
  getStateVersion(key: string, version: number): Promise<StateEntry | null>;
  updateState(key: string, value: unknown, createdBy: string): Promise<StateEntry | null>;
  deleteState(key: string): Promise<boolean>;
  addStateWatcher(key: string, agentId: string): Promise<void>;
  removeStateWatcher(key: string, agentId: string): Promise<void>;
  getStateWatchers(key: string): Promise<string[]>;
  getAllStateKeys(): Promise<string[]>;

  // Cleanup
  cleanupExpiredEntries(): Promise<void>;
}

export { InMemoryStorage } from './memory.js';
export { RedisStorage } from './redis.js';

// Re-export types from types.ts
export type { AgentInfo, Message, Task, VoteProposal, StateEntry, MessagePriority, TaskStatus } from '../types.js';
