/**
 * MCP Tool Handlers
 * Implements the handlers for all coordination bus tools
 */

import type { AgentRegistry } from '../agents/registry.js';
import type { CapabilityMatcher } from '../agents/capabilities.js';
import type { MessageRouter } from '../messaging/router.js';
import type { TaskManager } from '../tasks/manager.js';
import type { ConsensusService } from '../consensus/voting.js';
import type { StateService } from '../state/store.js';
import { getToolAnnotations } from './index.js';

// Define our own Tool type since McpTool doesn't exist in the SDK
interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
  readOnlyHint?: boolean;
  idempotentHint?: boolean;
  destructiveHint?: boolean;
}

/**
 * Tool handler dependencies
 */
export interface HandlerDependencies {
  agentRegistry: AgentRegistry;
  capabilityMatcher: CapabilityMatcher;
  messageRouter: MessageRouter;
  taskManager: TaskManager;
  consensusService: ConsensusService;
  stateService: StateService;
}

/**
 * Create tool registration handlers for the MCP server
 */
export function createToolHandlers(deps: HandlerDependencies): Record<string, ToolDefinition> {
  const {
    agentRegistry,
    capabilityMatcher,
    messageRouter,
    taskManager,
    consensusService,
    stateService,
  } = deps;

  return {
    // ==================== AGENT REGISTRATION ====================

    agent_register: {
      name: 'agent_register',
      description: 'Register an agent with the coordination bus. Agents register with their capabilities so they can be discovered and tasked.',
      inputSchema: {
        agentId: 'string',
        capabilities: ['string'],
        metadata: {
          role: 'string?',
          model: 'string?',
          specialization: 'string?',
          version: 'string?',
        },
      },
      outputSchema: {
        registered: 'boolean',
        assignedId: 'string',
        timestamp: 'number',
      },
      ...getToolAnnotations('agent_register'),
    },

    agent_discover: {
      name: 'agent_discover',
      description: 'Discover agents based on capability, status, or list all agents. Returns agents sorted by relevance.',
      inputSchema: {
        capability: 'string?',
        status: 'active|idle|offline?',
        limit: 'number?',
      },
      outputSchema: {
        agents: [{
          id: 'string',
          capabilities: ['string'],
          metadata: 'object',
          registeredAt: 'number',
          lastSeen: 'number',
          status: 'active|idle|offline',
        }],
        total: 'number',
      },
      ...getToolAnnotations('agent_discover'),
    },

    heartbeat: {
      name: 'heartbeat',
      description: 'Send a heartbeat to keep an agent active and update its last seen time. Agents should send heartbeats periodically to avoid being marked offline.',
      inputSchema: {
        agentId: 'string',
        status: 'active|idle|offline?',
      },
      outputSchema: {
        success: 'boolean',
        timestamp: 'number',
      },
      ...getToolAnnotations('heartbeat'),
    },

    // ==================== MESSAGING ====================

    send_message: {
      name: 'send_message',
      description: 'Send a direct message from one agent to another. Messages are queued for delivery and can be retrieved with receive_messages.',
      inputSchema: {
        from: 'string',
        to: 'string',
        message: 'any',
        priority: 'low|normal|high?',
        conversationId: 'string?',
        replyTo: 'string?',
        metadata: 'object?',
      },
      outputSchema: {
        messageId: 'string',
        timestamp: 'number',
        queued: 'boolean',
      },
      ...getToolAnnotations('send_message'),
    },

    receive_messages: {
      name: 'receive_messages',
      description: 'Retrieve messages sent to an agent. Messages are marked as delivered when retrieved. Use this to check for new messages.',
      inputSchema: {
        agentId: 'string',
        limit: 'number?',
        includeDelivered: 'boolean?',
        includeRead: 'boolean?',
      },
      outputSchema: {
        messages: [{
          id: 'string',
          from: 'string',
          to: 'string',
          message: 'any',
          priority: 'low|normal|high',
          conversationId: 'string?',
          timestamp: 'number',
          delivered: 'boolean',
          read: 'boolean',
        }],
        total: 'number',
      },
      ...getToolAnnotations('receive_messages'),
    },

    broadcast_message: {
      name: 'broadcast_message',
      description: 'Send a message to multiple agents at once. Each recipient gets a copy of the message.',
      inputSchema: {
        from: 'string',
        message: 'any',
        recipientIds: ['string'],
        priority: 'low|normal|high?',
        conversationId: 'string?',
      },
      outputSchema: {
        results: [{
          messageId: 'string',
          timestamp: 'number',
          queued: 'boolean',
        }],
      },
      ...getToolAnnotations('broadcast_message'),
    },

    publish_message: {
      name: 'publish_message',
      description: 'Publish a message to a topic. Agents must subscribe to the topic to receive messages. Useful for broadcast patterns.',
      inputSchema: {
        from: 'string',
        topic: 'string',
        message: 'any',
        priority: 'low|normal|high?',
      },
      outputSchema: {
        published: 'boolean',
        subscriberCount: 'number',
        results: [{
          messageId: 'string',
          recipient: 'string',
        }],
      },
      ...getToolAnnotations('publish_message'),
    },

    subscribe_topic: {
      name: 'subscribe_topic',
      description: 'Subscribe an agent to a topic to receive published messages. Agent must be registered first.',
      inputSchema: {
        agentId: 'string',
        topic: 'string',
      },
      outputSchema: {
        subscribed: 'boolean',
        topic: 'string',
      },
      ...getToolAnnotations('subscribe_topic'),
    },

    unsubscribe_topic: {
      name: 'unsubscribe_topic',
      description: 'Unsubscribe an agent from a topic. Omit topic parameter to unsubscribe from all topics.',
      inputSchema: {
        agentId: 'string',
        topic: 'string?',
      },
      outputSchema: {
        unsubscribed: 'boolean',
        topics: ['string'],
      },
      ...getToolAnnotations('unsubscribe_topic'),
    },

    // ==================== TASKS ====================

    create_task: {
      name: 'create_task',
      description: 'Create a new task that can be claimed by agents with matching capabilities. Tasks are distributed to agents based on capabilities.',
      inputSchema: {
        task: 'string',
        requiredCapabilities: ['string'],
        assignTo: 'string?',
        priority: 'low|normal|high?',
        metadata: 'object?',
      },
      outputSchema: {
        taskId: 'string',
        assignedTo: 'string?',
        timestamp: 'number',
      },
      ...getToolAnnotations('create_task'),
    },

    claim_task: {
      name: 'claim_task',
      description: 'Claim a pending task. Only pending tasks can be claimed. The agent claiming the task must match the required capabilities.',
      inputSchema: {
        taskId: 'string',
        agentId: 'string',
      },
      outputSchema: {
        claimed: 'boolean',
        task: {
          id: 'string',
          task: 'string',
          requiredCapabilities: ['string'],
          assignedTo: 'string',
          status: 'pending|claimed|in_progress|completed|failed|cancelled',
          priority: 'low|normal|high',
          createdAt: 'number',
        },
      },
      ...getToolAnnotations('claim_task'),
    },

    complete_task: {
      name: 'complete_task',
      description: 'Mark a task as completed or failed. Provide result on success or error message on failure.',
      inputSchema: {
        taskId: 'string',
        result: 'any?',
        error: 'string?',
      },
      outputSchema: {
        completed: 'boolean',
        taskId: 'string',
        timestamp: 'number',
      },
      ...getToolAnnotations('complete_task'),
    },

    get_task: {
      name: 'get_task',
      description: 'Get details of a specific task.',
      inputSchema: {
        taskId: 'string',
      },
      outputSchema: {
        task: {
          id: 'string',
          task: 'string',
          requiredCapabilities: ['string'],
          assignedTo: 'string?',
          status: 'pending|claimed|in_progress|completed|failed|cancelled',
          result: 'any?',
          error: 'string?',
          priority: 'low|normal|high',
          createdAt: 'number',
          claimedAt: 'number?',
          completedAt: 'number?',
        },
      },
      ...getToolAnnotations('get_task'),
    },

    list_tasks: {
      name: 'list_tasks',
      description: 'List tasks with optional filtering. Returns tasks sorted by creation time (newest first).',
      inputSchema: {
        agentId: 'string?',
        status: 'pending|claimed|in_progress|completed|failed|cancelled?',
        limit: 'number?',
      },
      outputSchema: {
        tasks: [{
          id: 'string',
          task: 'string',
          requiredCapabilities: ['string'],
          assignedTo: 'string?',
          status: 'pending|claimed|in_progress|completed|failed|cancelled',
          priority: 'low|normal|high',
          createdAt: 'number',
        }],
        total: 'number',
      },
      ...getToolAnnotations('list_tasks'),
    },

    auto_assign_tasks: {
      name: 'auto_assign_tasks',
      description: 'Automatically assign pending tasks to available agents based on capabilities and current workload.',
      inputSchema: {
        maxTasksPerAgent: 'number?',
        maxTasksToAssign: 'number?',
      },
      outputSchema: {
        assigned: 'number',
        assignments: [{
          taskId: 'string',
          agentId: 'string',
        }],
      },
      ...getToolAnnotations('auto_assign_tasks'),
    },

    // ==================== CONSENSUS ====================

    propose_vote: {
      name: 'propose_vote',
      description: 'Create a new voting proposal for agents to vote on. Participants vote on options until consensus is reached.',
      inputSchema: {
        proposal: 'string',
        options: ['string'],
        participants: ['string'],
        createdBy: 'string',
        threshold: 'majority|unanimous|supermajority|plurality?',
        metadata: 'object?',
      },
      outputSchema: {
        voteId: 'string',
        timestamp: 'number',
      },
      ...getToolAnnotations('propose_vote'),
    },

    cast_vote: {
      name: 'cast_vote',
      description: 'Cast a vote on an active proposal. Must be a participant in the vote.',
      inputSchema: {
        voteId: 'string',
        agentId: 'string',
        choice: 'string',
      },
      outputSchema: {
        recorded: 'boolean',
        voteId: 'string',
        choice: 'string',
        timestamp: 'number',
      },
      ...getToolAnnotations('cast_vote'),
    },

    get_consensus: {
      name: 'get_consensus',
      description: 'Calculate current consensus for a vote. Returns agreement level and current winner if any.',
      inputSchema: {
        voteId: 'string',
        threshold: 'majority|unanimous|supermajority|plurality?',
      },
      outputSchema: {
        consensus: 'string?',
        agreement: 'number',
        totalVotes: 'number',
        breakdown: 'object',
        status: 'active|completed|cancelled',
      },
      ...getToolAnnotations('get_consensus'),
    },

    complete_vote: {
      name: 'complete_vote',
      description: 'Mark a vote as completed. Can be used to close voting early.',
      inputSchema: {
        voteId: 'string',
      },
      outputSchema: {
        completed: 'boolean',
        voteId: 'string',
      },
      ...getToolAnnotations('complete_vote'),
    },

    list_votes: {
      name: 'list_votes',
      description: 'List voting proposals with optional filtering.',
      inputSchema: {
        status: 'active|completed|cancelled?',
        participant: 'string?',
        creator: 'string?',
      },
      outputSchema: {
        votes: [{
          id: 'string',
          proposal: 'string',
          options: ['string'],
          participants: ['string'],
          status: 'active|completed|cancelled',
          createdAt: 'number',
          createdBy: 'string',
        }],
        total: 'number',
      },
      ...getToolAnnotations('list_votes'),
    },

    // ==================== SHARED STATE ====================

    state_get: {
      name: 'state_get',
      description: 'Get a value from shared state. Supports versioned reads for optimistic locking.',
      inputSchema: {
        key: 'string',
        version: 'number?',
      },
      outputSchema: {
        value: 'any?',
        version: 'number',
        exists: 'boolean',
      },
      ...getToolAnnotations('state_get'),
    },

    state_set: {
      name: 'state_set',
      description: 'Set a value in shared state. Supports optimistic locking with requireVersion.',
      inputSchema: {
        key: 'string',
        value: 'any',
        requireVersion: 'number?',
        createdBy: 'string',
      },
      outputSchema: {
        set: 'boolean',
        version: 'number',
        created: 'boolean',
      },
      ...getToolAnnotations('state_set'),
    },

    state_delete: {
      name: 'state_delete',
      description: 'Delete a key from shared state.',
      inputSchema: {
        key: 'string',
      },
      outputSchema: {
        deleted: 'boolean',
        key: 'string',
      },
      ...getToolAnnotations('state_delete'),
    },

    state_get_keys: {
      name: 'state_get_keys',
      description: 'Get all keys in shared state.',
      inputSchema: {},
      outputSchema: {
        keys: ['string'],
        total: 'number',
      },
      ...getToolAnnotations('state_get_keys'),
    },

    // ==================== UTILITY ====================

    get_stats: {
      name: 'get_stats',
      description: 'Get statistics about the coordination bus including agents, tasks, messages, and votes.',
      inputSchema: {},
      outputSchema: {
        agents: {
          total: 'number',
          active: 'number',
          idle: 'number',
          offline: 'number',
        },
        tasks: {
          total: 'number',
          pending: 'number',
          claimed: 'number',
          inProgress: 'number',
          completed: 'number',
          failed: 'number',
        },
        messages: {
          total: 'number',
          pending: 'number',
          delivered: 'number',
        },
        votes: {
          total: 'number',
          active: 'number',
          completed: 'number',
        },
        state: {
          totalKeys: 'number',
          totalWatchers: 'number',
        },
      },
      ...getToolAnnotations('get_stats'),
    },

    cleanup: {
      name: 'cleanup',
      description: 'Clean up expired entries (stale agents, old messages, etc.). Use dryRun to preview what would be cleaned.',
      inputSchema: {
        dryRun: 'boolean?',
      },
      outputSchema: {
        cleaned: {
          agents: 'number',
          messages: 'number',
          tasks: 'number',
        },
        preview: {
          staleAgents: ['string'],
          expiredMessages: ['string'],
        },
      },
      ...getToolAnnotations('cleanup'),
    },
  };
}
