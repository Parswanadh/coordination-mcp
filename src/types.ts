/**
 * Core type definitions for the Multi-Agent Coordination Bus MCP Server
 */

/**
 * Message priority levels
 */
export enum MessagePriority {
  LOW = 'low',
  NORMAL = 'normal',
  HIGH = 'high'
}

/**
 * Task status
 */
export enum TaskStatus {
  PENDING = 'pending',
  CLAIMED = 'claimed',
  IN_PROGRESS = 'in_progress',
  COMPLETED = 'completed',
  FAILED = 'failed',
  CANCELLED = 'cancelled'
}

/**
 * Agent information
 */
export interface AgentInfo {
  id: string;
  capabilities: string[];
  metadata: {
    role?: string;
    model?: string;
    specialization?: string;
    version?: string;
    [key: string]: string | undefined;
  };
  registeredAt: number;
  lastSeen: number;
  status: 'active' | 'idle' | 'offline';
}

/**
 * Message structure for agent-to-agent communication
 */
export interface Message {
  id: string;
  from: string;
  to: string;
  message: unknown;
  priority: MessagePriority;
  conversationId?: string;
  timestamp: number;
  delivered: boolean;
  read: boolean;
  replyTo?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Task definition
 */
export interface Task {
  id: string;
  task: string;
  requiredCapabilities: string[];
  assignedTo?: string;
  status: TaskStatus;
  result?: unknown;
  error?: string;
  createdAt: number;
  claimedAt?: number;
  completedAt?: number;
  priority: MessagePriority;
  metadata?: Record<string, unknown>;
}

/**
 * Vote/proposal structure
 */
export interface VoteProposal {
  id: string;
  proposal: string;
  options: string[];
  participants: string[];
  votes: Map<string, string>; // agentId -> choice
  status: 'active' | 'completed' | 'cancelled';
  createdAt: number;
  completedAt?: number;
  createdBy: string;
  metadata?: Record<string, unknown>;
}

/**
 * Consensus result
 */
export interface ConsensusResult {
  voteId: string;
  consensus: string | null; // null if no consensus
  agreement: number; // 0-1, percentage of agreement
  totalVotes: number;
  breakdown: Record<string, number>; // option -> count
}

/**
 * State entry with version control
 */
export interface StateEntry {
  key: string;
  value: unknown;
  version: number;
  createdAt: number;
  updatedAt: number;
  createdBy: string;
  watchers: string[]; // agentIds watching this key
}

/**
 * State watch callback
 */
export type StateWatchCallback = (key: string, value: unknown, version: number) => void | Promise<void>;

/**
 * Storage backend type
 */
export type StorageBackend = 'memory' | 'redis';

/**
 * Configuration options
 */
export interface CoordinationConfig {
  backend: StorageBackend;
  redis?: {
    url: string;
    keyPrefix?: string;
  };
  messageTTL?: number; // Time to live for messages in milliseconds
  taskTTL?: number; // Time to live for tasks in milliseconds
  stateTTL?: number; // Time to live for state entries in milliseconds
  heartbeatInterval?: number; // Agent heartbeat interval in milliseconds
  heartbeatTimeout?: number; // Agent timeout in milliseconds
}

/**
 * Agent registration options
 */
export interface AgentRegistrationOptions {
  agentId: string;
  capabilities: string[];
  metadata?: {
    role?: string;
    model?: string;
    specialization?: string;
    version?: string;
    [key: string]: string | undefined;
  };
}

/**
 * Agent discovery options
 */
export interface AgentDiscoveryOptions {
  capability?: string;
  status?: AgentInfo['status'];
  limit?: number;
}

/**
 * Send message options
 */
export interface SendMessageOptions {
  from: string;
  to: string;
  message: unknown;
  priority?: MessagePriority;
  conversationId?: string;
  replyTo?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Receive messages options
 */
export interface ReceiveMessagesOptions {
  agentId: string;
  limit?: number;
  includeDelivered?: boolean;
  includeRead?: boolean;
}

/**
 * Create task options
 */
export interface CreateTaskOptions {
  task: string;
  requiredCapabilities: string[];
  assignTo?: string;
  priority?: MessagePriority;
  metadata?: Record<string, unknown>;
}

/**
 * Claim task options
 */
export interface ClaimTaskOptions {
  taskId: string;
  agentId: string;
}

/**
 * Complete task options
 */
export interface CompleteTaskOptions {
  taskId: string;
  result?: unknown;
  error?: string;
}

/**
 * Propose vote options
 */
export interface ProposeVoteOptions {
  proposal: string;
  options: string[];
  participants: string[];
  createdBy: string;
  requireUnanimous?: boolean;
  metadata?: Record<string, unknown>;
}

/**
 * Cast vote options
 */
export interface CastVoteOptions {
  voteId: string;
  agentId: string;
  choice: string;
}

/**
 * State get options
 */
export interface StateGetOptions {
  key: string;
  version?: number;
}

/**
 * State set options
 */
export interface StateSetOptions {
  key: string;
  value: unknown;
  requireVersion?: number;
  createdBy: string;
}

/**
 * State watch options
 */
export interface StateWatchOptions {
  key: string;
  agentId: string;
}

/**
 * Result from agent_register
 */
export interface AgentRegisterResult {
  registered: boolean;
  assignedId: string;
  timestamp: number;
}

/**
 * Result from agent_discover
 */
export interface AgentDiscoverResult {
  agents: AgentInfo[];
  total: number;
}

/**
 * Result from send_message
 */
export interface SendMessageResult {
  messageId: string;
  timestamp: number;
  queued: boolean;
}

/**
 * Result from receive_messages
 */
export interface ReceiveMessagesResult {
  messages: Message[];
  total: number;
}

/**
 * Result from create_task
 */
export interface CreateTaskResult {
  taskId: string;
  assignedTo: string | null;
  timestamp: number;
}

/**
 * Result from claim_task
 */
export interface ClaimTaskResult {
  claimed: boolean;
  task: Task | null;
}

/**
 * Result from complete_task
 */
export interface CompleteTaskResult {
  completed: boolean;
  taskId: string;
  timestamp: number;
}

/**
 * Result from propose_vote
 */
export interface ProposeVoteResult {
  voteId: string;
  timestamp: number;
}

/**
 * Result from cast_vote
 */
export interface CastVoteResult {
  recorded: boolean;
  voteId: string;
  choice: string;
  timestamp: number;
}

/**
 * Result from get_consensus
 */
export interface GetConsensusResult {
  consensus: string | null;
  agreement: number;
  totalVotes: number;
  breakdown: Record<string, number>;
  status: VoteProposal['status'];
}

/**
 * Result from state_get
 */
export interface StateGetResult {
  value: unknown;
  version: number;
  exists: boolean;
}

/**
 * Result from state_set
 */
export interface StateSetResult {
  set: boolean;
  version: number;
  created: boolean;
}

/**
 * Result from state_watch
 */
export interface StateWatchResult {
  watching: boolean;
  key: string;
}

/**
 * Result from state_unwatch
 */
export interface StateUnwatchResult {
  unwatched: boolean;
  key: string;
}
