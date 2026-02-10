/**
 * Redis storage implementation for Multi-Agent Coordination Bus
 */

import Redis from 'ioredis';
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

// Import enums as values
import { MessagePriority as MessagePriorityEnum, TaskStatus as TaskStatusEnum } from '../types.js';
import { buildRedisKey } from '../config.js';

/**
 * Redis storage implementation
 */
export class RedisStorage implements ICoordinationStorage {
  private client: Redis;
  private subscriber: Redis;
  private connected: boolean;
  private keyPrefix: string;
  private defaultTTL: number;

  constructor(url: string, keyPrefix: string = 'coordination:', defaultTTL: number = 86400000) {
    this.client = new Redis(url, { lazyConnect: true });
    this.subscriber = new Redis(url, { lazyConnect: true });
    this.connected = false;
    this.keyPrefix = keyPrefix;
    this.defaultTTL = defaultTTL;
  }

  async initialize(): Promise<void> {
    if (this.connected) {
      return;
    }
    await this.client.connect();
    await this.subscriber.connect();
    this.connected = true;
  }

  async close(): Promise<void> {
    await this.client.quit();
    await this.subscriber.quit();
    this.connected = false;
  }

  private key(type: string, identifier: string): string {
    return `${this.keyPrefix}${type}:${identifier}`;
  }

  private async setWithTTL(key: string, value: string, ttl?: number): Promise<void> {
    const expireMs = ttl || this.defaultTTL;
    const expireSec = Math.floor(expireMs / 1000);
    await this.client.setex(key, expireSec, value);
  }

  // Agent Registry
  async registerAgent(agent: AgentInfo): Promise<void> {
    const key = this.key('agent', agent.id);
    await this.setWithTTL(key, JSON.stringify(agent));
    await this.client.sadd(this.key('agents', 'all'), agent.id);

    // Index by capability
    for (const cap of agent.capabilities) {
      await this.client.sadd(this.key('capability', cap), agent.id);
    }
  }

  async getAgent(agentId: string): Promise<AgentInfo | null> {
    const data = await this.client.get(this.key('agent', agentId));
    if (!data) return null;
    return JSON.parse(data) as AgentInfo;
  }

  async getAllAgents(): Promise<AgentInfo[]> {
    const agentIds = await this.client.smembers(this.key('agents', 'all'));
    if (agentIds.length === 0) return [];

    const pipeline = this.client.pipeline();
    for (const id of agentIds) {
      pipeline.get(this.key('agent', id));
    }
    const results = await pipeline.exec();

    return results
      ?.filter(r => r && r[1])
      .map(r => JSON.parse(r[1] as string))
      .filter(a => a !== null) || [];
  }

  async findAgentsByCapability(capability: string): Promise<AgentInfo[]> {
    const agentIds = await this.client.smembers(this.key('capability', capability));
    if (agentIds.length === 0) return [];

    const pipeline = this.client.pipeline();
    for (const id of agentIds) {
      pipeline.get(this.key('agent', id));
    }
    const results = await pipeline.exec();

    return results
      ?.filter(r => r && r[1])
      .map(r => JSON.parse(r[1] as string))
      .filter(a => a !== null) || [];
  }

  async updateAgentStatus(agentId: string, status: AgentInfo['status']): Promise<void> {
    const agent = await this.getAgent(agentId);
    if (agent) {
      agent.status = status;
      agent.lastSeen = Date.now();
      await this.registerAgent(agent);
    }
  }

  async updateAgentHeartbeat(agentId: string): Promise<void> {
    const agent = await this.getAgent(agentId);
    if (agent) {
      agent.lastSeen = Date.now();
      await this.registerAgent(agent);
    }
  }

  async removeAgent(agentId: string): Promise<boolean> {
    const agent = await this.getAgent(agentId);
    if (!agent) return false;

    await this.client.del(this.key('agent', agentId));
    await this.client.srem(this.key('agents', 'all'), agentId);

    for (const cap of agent.capabilities) {
      await this.client.srem(this.key('capability', cap), agentId);
    }

    return true;
  }

  // Messaging
  async storeMessage(message: Message): Promise<void> {
    const key = this.key('message', message.id);
    await this.setWithTTL(key, JSON.stringify(message));
    await this.client.lpush(this.key('messages', message.to), message.id);
    await this.client.ltrim(this.key('messages', message.to), 0, 999); // Keep last 1000 messages
  }

  async getMessagesForAgent(agentId: string, limit?: number): Promise<Message[]> {
    const count = limit || 50;
    const messageIds = await this.client.lrange(this.key('messages', agentId), 0, count - 1);

    if (messageIds.length === 0) return [];

    const pipeline = this.client.pipeline();
    for (const id of messageIds) {
      pipeline.get(this.key('message', id));
    }
    const results = await pipeline.exec();

    return results
      ?.filter(r => r && r[1])
      .map(r => JSON.parse(r[1] as string))
      .filter(m => m !== null)
      .sort((a, b) => b.timestamp - a.timestamp) || [];
  }

  async getMessage(messageId: string): Promise<Message | null> {
    const data = await this.client.get(this.key('message', messageId));
    if (!data) return null;
    return JSON.parse(data) as Message;
  }

  async markMessageDelivered(messageId: string): Promise<void> {
    const message = await this.getMessage(messageId);
    if (message) {
      message.delivered = true;
      await this.storeMessage(message);
    }
  }

  async markMessageRead(messageId: string): Promise<void> {
    const message = await this.getMessage(messageId);
    if (message) {
      message.read = true;
      await this.storeMessage(message);
    }
  }

  async deleteMessage(messageId: string): Promise<boolean> {
    const message = await this.getMessage(messageId);
    if (!message) return false;

    await this.client.del(this.key('message', messageId));
    await this.client.lrem(this.key('messages', message.to), 0, messageId);
    return true;
  }

  // Tasks
  async createTask(task: Task): Promise<void> {
    const key = this.key('task', task.id);
    await this.setWithTTL(key, JSON.stringify(task));
    await this.client.sadd(this.key('tasks', 'all'), task.id);
    await this.client.sadd(this.key('tasks', 'status:' + task.status), task.id);

    for (const cap of task.requiredCapabilities) {
      await this.client.sadd(this.key('tasks', 'capability:' + cap), task.id);
    }
  }

  async getTask(taskId: string): Promise<Task | null> {
    const data = await this.client.get(this.key('task', taskId));
    if (!data) return null;
    return JSON.parse(data) as Task;
  }

  async getAllTasks(): Promise<Task[]> {
    const taskIds = await this.client.smembers(this.key('tasks', 'all'));
    if (taskIds.length === 0) return [];

    const pipeline = this.client.pipeline();
    for (const id of taskIds) {
      pipeline.get(this.key('task', id));
    }
    const results = await pipeline.exec();

    return results
      ?.filter(r => r && r[1])
      .map(r => JSON.parse(r[1] as string))
      .filter(t => t !== null) || [];
  }

  async getTasksByStatus(status: TaskStatus): Promise<Task[]> {
    const taskIds = await this.client.smembers(this.key('tasks', 'status:' + status));
    if (taskIds.length === 0) return [];

    const pipeline = this.client.pipeline();
    for (const id of taskIds) {
      pipeline.get(this.key('task', id));
    }
    const results = await pipeline.exec();

    return results
      ?.filter(r => r && r[1])
      .map(r => JSON.parse(r[1] as string))
      .filter(t => t !== null) || [];
  }

  async getTasksForAgent(agentId: string): Promise<Task[]> {
    const allTasks = await this.getAllTasks();
    return allTasks.filter(task => task.assignedTo === agentId);
  }

  async findPendingTasksByCapabilities(capabilities: string[]): Promise<Task[]> {
    const taskIdsSet = new Set<string>();

    for (const cap of capabilities) {
      const ids = await this.client.smembers(this.key('tasks', 'capability:' + cap));
      for (const id of ids) {
        taskIdsSet.add(id);
      }
    }

    if (taskIdsSet.size === 0) return [];

    const pipeline = this.client.pipeline();
    for (const id of taskIdsSet) {
      pipeline.get(this.key('task', id));
    }
    const results = await pipeline.exec();

    return results
      ?.filter(r => r && r[1])
      .map(r => JSON.parse(r[1] as string))
      .filter((t: Task) => t.status === TaskStatusEnum.PENDING)
      .sort((a, b) => {
        const priorityOrder: Record<MessagePriority, number> = {
          [MessagePriorityEnum.HIGH]: 0,
          [MessagePriorityEnum.NORMAL]: 1,
          [MessagePriorityEnum.LOW]: 2,
        };
        const priorityDiff = priorityOrder[a.priority] - priorityOrder[b.priority];
        if (priorityDiff !== 0) return priorityDiff;
        return a.createdAt - b.createdAt;
      }) || [];
  }

  async updateTaskStatus(taskId: string, status: TaskStatus): Promise<void> {
    const task = await this.getTask(taskId);
    if (task) {
      const oldStatus = task.status;
      task.status = status;
      await this.createTask(task);
      await this.client.srem(this.key('tasks', 'status:' + oldStatus), taskId);
    }
  }

  async assignTask(taskId: string, agentId: string): Promise<void> {
    const task = await this.getTask(taskId);
    if (task) {
      task.assignedTo = agentId;
      task.status = TaskStatusEnum.CLAIMED;
      task.claimedAt = Date.now();
      await this.createTask(task);
    }
  }

  async completeTask(taskId: string, result?: unknown, error?: string): Promise<void> {
    const task = await this.getTask(taskId);
    if (task) {
      task.status = error ? TaskStatusEnum.FAILED : TaskStatusEnum.COMPLETED;
      task.result = result;
      task.error = error;
      task.completedAt = Date.now();
      await this.createTask(task);
    }
  }

  async deleteTask(taskId: string): Promise<boolean> {
    const task = await this.getTask(taskId);
    if (!task) return false;

    await this.client.del(this.key('task', taskId));
    await this.client.srem(this.key('tasks', 'all'), taskId);
    await this.client.srem(this.key('tasks', 'status:' + task.status), taskId);

    for (const cap of task.requiredCapabilities) {
      await this.client.srem(this.key('tasks', 'capability:' + cap), taskId);
    }

    return true;
  }

  // Consensus/Voting
  async createVote(proposal: VoteProposal): Promise<void> {
    const key = this.key('vote', proposal.id);
    await this.setWithTTL(key, JSON.stringify(proposal));
    await this.client.sadd(this.key('votes', 'all'), proposal.id);

    // Store votes in a hash for easy counting
    for (const [agentId, choice] of proposal.votes.entries()) {
      await this.client.hset(this.key('vote_votes', proposal.id), agentId, choice);
    }
  }

  async getVote(voteId: string): Promise<VoteProposal | null> {
    const data = await this.client.get(this.key('vote', voteId));
    if (!data) return null;

    const proposal: VoteProposal = JSON.parse(data);
    // Load votes from hash
    const votesData = await this.client.hgetall(this.key('vote_votes', voteId));
    proposal.votes = new Map(Object.entries(votesData));

    return proposal;
  }

  async getAllVotes(): Promise<VoteProposal[]> {
    const voteIds = await this.client.smembers(this.key('votes', 'all'));
    if (voteIds.length === 0) return [];

    const votes: VoteProposal[] = [];
    for (const id of voteIds) {
      const vote = await this.getVote(id);
      if (vote) votes.push(vote);
    }

    return votes;
  }

  async castVote(voteId: string, agentId: string, choice: string): Promise<void> {
    await this.client.hset(this.key('vote_votes', voteId), agentId, choice);

    const proposal = await this.getVote(voteId);
    if (proposal) {
      proposal.votes.set(agentId, choice);
      await this.createVote(proposal);
    }
  }

  async getVoteCount(voteId: string): Promise<Map<string, number>> {
    const votesData = await this.client.hgetall(this.key('vote_votes', voteId));
    const counts = new Map<string, number>();

    for (const choice of Object.values(votesData)) {
      counts.set(choice, (counts.get(choice) || 0) + 1);
    }

    return counts;
  }

  async completeVote(voteId: string): Promise<void> {
    const proposal = await this.getVote(voteId);
    if (proposal) {
      proposal.status = 'completed';
      proposal.completedAt = Date.now();
      await this.createVote(proposal);
    }
  }

  // Shared State
  async setState(entry: StateEntry): Promise<void> {
    const key = this.key('state', entry.key);
    await this.setWithTTL(key, JSON.stringify(entry));

    // Track watchers separately
    if (entry.watchers.length > 0) {
      await this.client.del(this.key('state_watchers', entry.key));
      if (entry.watchers.length > 0) {
        await this.client.sadd(this.key('state_watchers', entry.key), ...entry.watchers);
      }
    }
  }

  async getState(key: string): Promise<StateEntry | null> {
    const data = await this.client.get(this.key('state', key));
    if (!data) return null;

    const entry: StateEntry = JSON.parse(data);
    // Load watchers
    const watchers = await this.client.smembers(this.key('state_watchers', key));
    entry.watchers = watchers;

    return entry;
  }

  async getStateVersion(key: string, version: number): Promise<StateEntry | null> {
    const entry = await this.getState(key);
    if (entry && entry.version === version) {
      return entry;
    }
    return null;
  }

  async updateState(key: string, value: unknown, createdBy: string): Promise<StateEntry | null> {
    const existing = await this.getState(key);
    const entry: StateEntry = {
      key,
      value,
      version: existing ? existing.version + 1 : 1,
      createdAt: existing ? existing.createdAt : Date.now(),
      updatedAt: Date.now(),
      createdBy,
      watchers: existing?.watchers || [],
    };
    await this.setState(entry);

    // Publish change notification
    await this.client.publish(this.key('state_notify', key), JSON.stringify(entry));

    return entry;
  }

  async deleteState(key: string): Promise<boolean> {
    await this.client.del(this.key('state', key));
    await this.client.del(this.key('state_watchers', key));
    return true;
  }

  async addStateWatcher(key: string, agentId: string): Promise<void> {
    await this.client.sadd(this.key('state_watchers', key), agentId);
  }

  async removeStateWatcher(key: string, agentId: string): Promise<void> {
    await this.client.srem(this.key('state_watchers', key), agentId);
  }

  async getStateWatchers(key: string): Promise<string[]> {
    return await this.client.smembers(this.key('state_watchers', key));
  }

  async getAllStateKeys(): Promise<string[]> {
    const keys = await this.client.keys(this.key('state', '*'));
    return keys.map(k => k.replace(this.key('state', ''), ''));
  }

  // Cleanup
  async cleanupExpiredEntries(): Promise<void> {
    // Redis handles TTL automatically, so this is a no-op
    // Could implement additional cleanup logic here if needed
  }
}
