/**
 * Multi-Agent Coordination Bus MCP Server
 * Main server implementation
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { AnySchema } from '@modelcontextprotocol/sdk/server/zod-compat.js';
import {
  AgentRegistry,
} from './agents/registry.js';
import { CapabilityMatcher } from './agents/capabilities.js';
import { MessageRouter } from './messaging/router.js';
import { TaskManager } from './tasks/manager.js';
import { ConsensusService } from './consensus/voting.js';
import { StateService } from './state/store.js';
import { InMemoryStorage, RedisStorage } from './storage/index.js';
import { config, mcpConfig } from './config.js';

// Import enums as values
import { MessagePriority, TaskStatus } from './types.js';

/**
 * Create the coordination services
 */
async function createServices() {
  // Create storage backend
  const storage = config.backend === 'redis'
    ? new RedisStorage(
        config.redis?.url || 'redis://localhost:6379',
        config.redis?.keyPrefix || 'coordination:',
        config.messageTTL
      )
    : new InMemoryStorage();

  await storage.initialize();

  // Create services
  const agentRegistry = new AgentRegistry(storage);
  const capabilityMatcher = new CapabilityMatcher(agentRegistry);
  const messageRouter = new MessageRouter(storage);
  const taskManager = new TaskManager(storage);
  const consensusService = new ConsensusService(storage);
  const stateService = new StateService(storage);

  return {
    storage,
    agentRegistry,
    capabilityMatcher,
    messageRouter,
    taskManager,
    consensusService,
    stateService,
  };
}

// Type for tool handler arguments
type ToolArgs = Record<string, unknown>;

/**
 * Create and configure the MCP server
 */
async function createServer() {
  const services = await createServices();

  // Create MCP server
  const server = new McpServer({
    name: mcpConfig.name,
    version: mcpConfig.version,
  });

  // ==================== AGENT REGISTRATION ====================

  server.registerTool(
    'agent_register',
    {
      description: 'Register an agent with the coordination bus. Agents register with their capabilities so they can be discovered and tasked.',
      inputSchema: {
        type: 'object',
        properties: {
          agentId: { type: 'string', description: 'Unique identifier for the agent' },
          capabilities: { type: 'array', items: { type: 'string' }, description: 'List of capabilities the agent provides' },
          metadata: {
            type: 'object',
            properties: {
              role: { type: 'string', description: 'Agent role (e.g., "researcher", "coder")' },
              model: { type: 'string', description: 'Model used by the agent' },
              specialization: { type: 'string', description: 'Agent specialization' },
              version: { type: 'string', description: 'Agent version' },
            },
            additionalProperties: true,
          },
        },
        required: ['agentId', 'capabilities'],
      } as unknown as AnySchema,
    },
    async (args: ToolArgs) => {
      const result = await services.agentRegistry.register({
        agentId: args.agentId as string,
        capabilities: args.capabilities as string[],
        metadata: args.metadata as Record<string, string> | undefined,
      });

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify(result, null, 2),
        }],
      };
    }
  );

  server.registerTool(
    'agent_discover',
    {
      description: 'Discover agents based on capability, status, or list all agents. Returns agents sorted by relevance.',
      inputSchema: {
        type: 'object',
        properties: {
          capability: { type: 'string', description: 'Filter by capability' },
          status: {
            type: 'string',
            enum: ['active', 'idle', 'offline'],
            description: 'Filter by status',
          },
          limit: { type: 'number', description: 'Maximum number of results' },
        },
      } as unknown as AnySchema,
    },
    async (args: ToolArgs) => {
      const result = await services.agentRegistry.discover({
        capability: args.capability as string | undefined,
        status: args.status as 'active' | 'idle' | 'offline' | undefined,
        limit: args.limit as number | undefined,
      });

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify(result, null, 2),
        }],
      };
    }
  );

  server.registerTool(
    'heartbeat',
    {
      description: 'Send a heartbeat to keep an agent active. Agents should send heartbeats periodically.',
      inputSchema: {
        type: 'object',
        properties: {
          agentId: { type: 'string', description: 'Agent ID' },
          status: {
            type: 'string',
            enum: ['active', 'idle', 'offline'],
            description: 'Agent status',
          },
        },
        required: ['agentId'],
      } as unknown as AnySchema,
    },
    async (args: ToolArgs) => {
      await services.agentRegistry.setStatus(
        args.agentId as string,
        (args.status as 'active' | 'idle' | 'offline') || 'active'
      );

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify({ success: true, timestamp: Date.now() }, null, 2),
        }],
      };
    }
  );

  // ==================== MESSAGING ====================

  server.registerTool(
    'send_message',
    {
      description: 'Send a direct message from one agent to another. Messages are queued for delivery.',
      inputSchema: {
        type: 'object',
        properties: {
          from: { type: 'string', description: 'Sender agent ID' },
          to: { type: 'string', description: 'Recipient agent ID' },
          message: {},
          priority: {
            type: 'string',
            enum: ['low', 'normal', 'high'],
            description: 'Message priority',
          },
          conversationId: { type: 'string', description: 'Conversation ID for threading' },
          replyTo: { type: 'string', description: 'Message ID this is replying to' },
          metadata: { type: 'object', description: 'Additional metadata' },
        },
        required: ['from', 'to', 'message'],
      } as unknown as AnySchema,
    },
    async (args: ToolArgs) => {
      const result = await services.messageRouter.send({
        from: args.from as string,
        to: args.to as string,
        message: args.message,
        priority: (args.priority as 'low' | 'normal' | 'high' || 'normal') as MessagePriority,
        conversationId: args.conversationId as string | undefined,
        replyTo: args.replyTo as string | undefined,
        metadata: args.metadata as Record<string, unknown> | undefined,
      });

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify(result, null, 2),
        }],
      };
    }
  );

  server.registerTool(
    'receive_messages',
    {
      description: 'Retrieve messages sent to an agent. Messages are marked as delivered when retrieved.',
      inputSchema: {
        type: 'object',
        properties: {
          agentId: { type: 'string', description: 'Agent ID to receive messages for' },
          limit: { type: 'number', description: 'Maximum number of messages' },
          includeDelivered: { type: 'boolean', description: 'Include already delivered messages' },
          includeRead: { type: 'boolean', description: 'Include already read messages' },
        },
        required: ['agentId'],
      } as unknown as AnySchema,
    },
    async (args: ToolArgs) => {
      const result = await services.messageRouter.receive({
        agentId: args.agentId as string,
        limit: args.limit as number | undefined,
        includeDelivered: args.includeDelivered as boolean | undefined,
        includeRead: args.includeRead as boolean | undefined,
      });

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify(result, null, 2),
        }],
      };
    }
  );

  server.registerTool(
    'broadcast_message',
    {
      description: 'Send a message to multiple agents at once.',
      inputSchema: {
        type: 'object',
        properties: {
          from: { type: 'string', description: 'Sender agent ID' },
          message: {},
          recipientIds: { type: 'array', items: { type: 'string' }, description: 'List of recipient agent IDs' },
          priority: {
            type: 'string',
            enum: ['low', 'normal', 'high'],
            description: 'Message priority',
          },
          conversationId: { type: 'string', description: 'Conversation ID for threading' },
        },
        required: ['from', 'message', 'recipientIds'],
      } as unknown as AnySchema,
    },
    async (args: ToolArgs) => {
      const results = await services.messageRouter.broadcast(
        args.from as string,
        args.message,
        args.recipientIds as string[],
        {
          priority: (args.priority as 'low' | 'normal' | 'high' || 'normal') as MessagePriority,
          conversationId: args.conversationId as string | undefined,
        }
      );

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify({ results }, null, 2),
        }],
      };
    }
  );

  server.registerTool(
    'publish_message',
    {
      description: 'Publish a message to a topic. Agents must subscribe to the topic to receive messages.',
      inputSchema: {
        type: 'object',
        properties: {
          from: { type: 'string', description: 'Sender agent ID' },
          topic: { type: 'string', description: 'Topic to publish to' },
          message: {},
          priority: {
            type: 'string',
            enum: ['low', 'normal', 'high'],
            description: 'Message priority',
          },
        },
        required: ['from', 'topic', 'message'],
      } as unknown as AnySchema,
    },
    async (args: ToolArgs) => {
      const results = await services.messageRouter.publish(
        args.from as string,
        args.topic as string,
        args.message,
        { priority: ((args.priority as 'low' | 'normal' | 'high') || 'normal') as MessagePriority }
      );

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify({
            published: true,
            subscriberCount: results.length,
            results,
          }, null, 2),
        }],
      };
    }
  );

  server.registerTool(
    'subscribe_topic',
    {
      description: 'Subscribe an agent to a topic to receive published messages.',
      inputSchema: {
        type: 'object',
        properties: {
          agentId: { type: 'string', description: 'Agent ID to subscribe' },
          topic: { type: 'string', description: 'Topic to subscribe to' },
        },
        required: ['agentId', 'topic'],
      } as unknown as AnySchema,
    },
    async (args: ToolArgs) => {
      services.messageRouter.subscribe(args.agentId as string, args.topic as string);

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify({ subscribed: true, topic: args.topic }, null, 2),
        }],
      };
    }
  );

  server.registerTool(
    'unsubscribe_topic',
    {
      description: 'Unsubscribe an agent from a topic.',
      inputSchema: {
        type: 'object',
        properties: {
          agentId: { type: 'string', description: 'Agent ID to unsubscribe' },
          topic: { type: 'string', description: 'Topic to unsubscribe from (omit for all topics)' },
        },
        required: ['agentId'],
      } as unknown as AnySchema,
    },
    async (args: ToolArgs) => {
      services.messageRouter.unsubscribe(
        args.agentId as string,
        args.topic as string | undefined
      );

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify({ unsubscribed: true }, null, 2),
        }],
      };
    }
  );

  // ==================== TASKS ====================

  server.registerTool(
    'create_task',
    {
      description: 'Create a new task that can be claimed by agents with matching capabilities.',
      inputSchema: {
        type: 'object',
        properties: {
          task: { type: 'string', description: 'Task description' },
          requiredCapabilities: { type: 'array', items: { type: 'string' }, description: 'Capabilities required to complete the task' },
          assignTo: { type: 'string', description: 'Specific agent to assign to' },
          priority: {
            type: 'string',
            enum: ['low', 'normal', 'high'],
            description: 'Task priority',
          },
          metadata: { type: 'object', description: 'Additional metadata' },
        },
        required: ['task', 'requiredCapabilities'],
      } as unknown as AnySchema,
    },
    async (args: ToolArgs) => {
      const result = await services.taskManager.create({
        task: args.task as string,
        requiredCapabilities: args.requiredCapabilities as string[],
        assignTo: args.assignTo as string | undefined,
        priority: (args.priority as 'low' | 'normal' | 'high' || 'normal') as MessagePriority,
        metadata: args.metadata as Record<string, unknown> | undefined,
      });

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify(result, null, 2),
        }],
      };
    }
  );

  server.registerTool(
    'claim_task',
    {
      description: 'Claim a pending task. Only pending tasks can be claimed.',
      inputSchema: {
        type: 'object',
        properties: {
          taskId: { type: 'string', description: 'Task ID to claim' },
          agentId: { type: 'string', description: 'Agent ID claiming the task' },
        },
        required: ['taskId', 'agentId'],
      } as unknown as AnySchema,
    },
    async (args: ToolArgs) => {
      const result = await services.taskManager.claim({
        taskId: args.taskId as string,
        agentId: args.agentId as string,
      });

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify(result, null, 2),
        }],
      };
    }
  );

  server.registerTool(
    'complete_task',
    {
      description: 'Mark a task as completed or failed.',
      inputSchema: {
        type: 'object',
        properties: {
          taskId: { type: 'string', description: 'Task ID to complete' },
          result: {},
          error: { type: 'string', description: 'Error message if task failed' },
        },
        required: ['taskId'],
      } as unknown as AnySchema,
    },
    async (args: ToolArgs) => {
      const result = await services.taskManager.complete({
        taskId: args.taskId as string,
        result: args.result,
        error: args.error as string | undefined,
      });

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify(result, null, 2),
        }],
      };
    }
  );

  server.registerTool(
    'get_task',
    {
      description: 'Get details of a specific task.',
      inputSchema: {
        type: 'object',
        properties: {
          taskId: { type: 'string', description: 'Task ID to retrieve' },
        },
        required: ['taskId'],
      } as unknown as AnySchema,
    },
    async (args: ToolArgs) => {
      const task = await services.taskManager.getTask(args.taskId as string);

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify({ task }, null, 2),
        }],
      };
    }
  );

  server.registerTool(
    'list_tasks',
    {
      description: 'List tasks with optional filtering.',
      inputSchema: {
        type: 'object',
        properties: {
          agentId: { type: 'string', description: 'Filter by agent ID' },
          status: {
            type: 'string',
            enum: ['pending', 'claimed', 'in_progress', 'completed', 'failed', 'cancelled'],
            description: 'Filter by status',
          },
          limit: { type: 'number', description: 'Maximum number of results' },
        },
      } as unknown as AnySchema,
    },
    async (args: ToolArgs) => {
      let tasks;

      if (args.agentId) {
        tasks = await services.taskManager.getTasksForAgent(args.agentId as string);
      } else if (args.status) {
        tasks = await services.taskManager.getTasksByStatus(args.status as TaskStatus);
      } else {
        tasks = await services.taskManager.getAllTasks();
      }

      const limit = args.limit as number | undefined;
      const limited = limit ? tasks.slice(0, limit) : tasks;

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify({ tasks: limited, total: tasks.length }, null, 2),
        }],
      };
    }
  );

  server.registerTool(
    'auto_assign_tasks',
    {
      description: 'Automatically assign pending tasks to available agents based on capabilities.',
      inputSchema: {
        type: 'object',
        properties: {
          maxTasksPerAgent: { type: 'number', description: 'Maximum tasks to assign per agent' },
          maxTasksToAssign: { type: 'number', description: 'Maximum total tasks to assign' },
        },
      } as unknown as AnySchema,
    },
    async (args: ToolArgs) => {
      const agents = await services.agentRegistry.getAllAgents();
      const agentInfo = agents
        .filter(a => a.status === 'active')
        .map(a => ({ id: a.id, capabilities: a.capabilities }));

      const assigned = await services.taskManager.autoAssign(agentInfo, {
        maxTasksPerAgent: (args.maxTasksPerAgent as number) || 5,
        maxTasksToAssign: (args.maxTasksToAssign as number) || 100,
      });

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify({ assigned }, null, 2),
        }],
      };
    }
  );

  // ==================== CONSENSUS ====================

  server.registerTool(
    'propose_vote',
    {
      description: 'Create a new voting proposal for agents to vote on.',
      inputSchema: {
        type: 'object',
        properties: {
          proposal: { type: 'string', description: 'Proposal description' },
          options: { type: 'array', items: { type: 'string' }, description: 'Voting options (at least 2)' },
          participants: { type: 'array', items: { type: 'string' }, description: 'Agent IDs that can vote' },
          createdBy: { type: 'string', description: 'Agent ID creating the proposal' },
          threshold: {
            type: 'string',
            enum: ['majority', 'unanimous', 'supermajority', 'plurality'],
            description: 'Consensus threshold',
          },
          metadata: { type: 'object', description: 'Additional metadata' },
        },
        required: ['proposal', 'options', 'participants', 'createdBy'],
      } as unknown as AnySchema,
    },
    async (args: ToolArgs) => {
      const result = await services.consensusService.propose({
        proposal: args.proposal as string,
        options: args.options as string[],
        participants: args.participants as string[],
        createdBy: args.createdBy as string,
        metadata: args.metadata as Record<string, unknown> | undefined,
      });

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify(result, null, 2),
        }],
      };
    }
  );

  server.registerTool(
    'cast_vote',
    {
      description: 'Cast a vote on an active proposal.',
      inputSchema: {
        type: 'object',
        properties: {
          voteId: { type: 'string', description: 'Vote proposal ID' },
          agentId: { type: 'string', description: 'Agent ID casting the vote' },
          choice: { type: 'string', description: 'Selected option' },
        },
        required: ['voteId', 'agentId', 'choice'],
      } as unknown as AnySchema,
    },
    async (args: ToolArgs) => {
      const result = await services.consensusService.castVote({
        voteId: args.voteId as string,
        agentId: args.agentId as string,
        choice: args.choice as string,
      });

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify(result, null, 2),
        }],
      };
    }
  );

  server.registerTool(
    'get_consensus',
    {
      description: 'Calculate current consensus for a vote.',
      inputSchema: {
        type: 'object',
        properties: {
          voteId: { type: 'string', description: 'Vote proposal ID' },
          threshold: {
            type: 'string',
            enum: ['majority', 'unanimous', 'supermajority', 'plurality'],
            description: 'Consensus threshold',
          },
        },
        required: ['voteId'],
      } as unknown as AnySchema,
    },
    async (args: ToolArgs) => {
      const result = await services.consensusService.getConsensus(
        args.voteId as string,
        { threshold: (args.threshold as 'majority' | 'unanimous' | 'supermajority' | 'plurality') || 'majority' }
      );

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify(result, null, 2),
        }],
      };
    }
  );

  server.registerTool(
    'complete_vote',
    {
      description: 'Mark a vote as completed.',
      inputSchema: {
        type: 'object',
        properties: {
          voteId: { type: 'string', description: 'Vote proposal ID to complete' },
        },
        required: ['voteId'],
      } as unknown as AnySchema,
    },
    async (args: ToolArgs) => {
      await services.consensusService.completeVote(args.voteId as string);

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify({ completed: true, voteId: args.voteId }, null, 2),
        }],
      };
    }
  );

  server.registerTool(
    'list_votes',
    {
      description: 'List voting proposals with optional filtering.',
      inputSchema: {
        type: 'object',
        properties: {
          status: {
            type: 'string',
            enum: ['active', 'completed', 'cancelled'],
            description: 'Filter by status',
          },
          participant: { type: 'string', description: 'Filter by participant agent ID' },
          creator: { type: 'string', description: 'Filter by creator agent ID' },
        },
      } as unknown as AnySchema,
    },
    async (args: ToolArgs) => {
      let votes = await services.consensusService.getActiveVotes();

      if (args.status === 'active') {
        votes = await services.consensusService.getActiveVotes();
      } else if (args.creator) {
        votes = await services.consensusService.getVotesByCreator(args.creator as string);
      } else if (args.participant) {
        votes = await services.consensusService.getVotesByParticipant(args.participant as string);
      }

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify({ votes, total: votes.length }, null, 2),
        }],
      };
    }
  );

  // ==================== SHARED STATE ====================

  server.registerTool(
    'state_get',
    {
      description: 'Get a value from shared state. Supports versioned reads.',
      inputSchema: {
        type: 'object',
        properties: {
          key: { type: 'string', description: 'State key' },
          version: { type: 'number', description: 'Specific version to retrieve' },
        },
        required: ['key'],
      } as unknown as AnySchema,
    },
    async (args: ToolArgs) => {
      const result = await services.stateService.get({
        key: args.key as string,
        version: args.version as number | undefined,
      });

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify(result, null, 2),
        }],
      };
    }
  );

  server.registerTool(
    'state_set',
    {
      description: 'Set a value in shared state. Supports optimistic locking.',
      inputSchema: {
        type: 'object',
        properties: {
          key: { type: 'string', description: 'State key' },
          value: {},
          requireVersion: { type: 'number', description: 'Required version for optimistic locking' },
          createdBy: { type: 'string', description: 'Agent ID making the change' },
        },
        required: ['key', 'value', 'createdBy'],
      } as unknown as AnySchema,
    },
    async (args: ToolArgs) => {
      const result = await services.stateService.set({
        key: args.key as string,
        value: args.value,
        requireVersion: args.requireVersion as number | undefined,
        createdBy: args.createdBy as string,
      });

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify(result, null, 2),
        }],
      };
    }
  );

  server.registerTool(
    'state_delete',
    {
      description: 'Delete a key from shared state.',
      inputSchema: {
        type: 'object',
        properties: {
          key: { type: 'string', description: 'State key to delete' },
        },
        required: ['key'],
      } as unknown as AnySchema,
    },
    async (args: ToolArgs) => {
      const deleted = await services.stateService.delete(args.key as string);

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify({ deleted, key: args.key }, null, 2),
        }],
      };
    }
  );

  server.registerTool(
    'state_get_keys',
    {
      description: 'Get all keys in shared state.',
      inputSchema: {
        type: 'object',
        properties: {},
      } as unknown as AnySchema,
    },
    async () => {
      const keys = await services.stateService.getKeys();

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify({ keys, total: keys.length }, null, 2),
        }],
      };
    }
  );

  // ==================== UTILITY ====================

  server.registerTool(
    'get_stats',
    {
      description: 'Get statistics about the coordination bus.',
      inputSchema: {
        type: 'object',
        properties: {},
      } as unknown as AnySchema,
    },
    async () => {
      const [allAgents, taskStats, voteStats, stateStats] = await Promise.all([
        services.agentRegistry.getAllAgents(),
        services.taskManager.getStats(),
        services.consensusService.getStats(),
        services.stateService.getStats(),
      ]);

      const stats = {
        agents: {
          total: allAgents.length,
          active: allAgents.filter(a => a.status === 'active').length,
          idle: allAgents.filter(a => a.status === 'idle').length,
          offline: allAgents.filter(a => a.status === 'offline').length,
        },
        tasks: taskStats,
        votes: voteStats,
        state: stateStats,
      };

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify(stats, null, 2),
        }],
      };
    }
  );

  server.registerTool(
    'cleanup',
    {
      description: 'Clean up expired entries (stale agents, old messages, etc.).',
      inputSchema: {
        type: 'object',
        properties: {
          dryRun: { type: 'boolean', description: 'Preview without deleting' },
        },
      } as unknown as AnySchema,
    },
    async (args: ToolArgs) => {
      const dryRun = (args.dryRun as boolean) || false;

      // Get stale agents
      const staleAgents = await services.agentRegistry.getStaleAgents(config.heartbeatTimeout || 120000);

      if (!dryRun) {
        await services.storage.cleanupExpiredEntries();
      }

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify({
            cleaned: {
              agents: dryRun ? 0 : staleAgents.length,
            },
            preview: {
              staleAgents: staleAgents.map(a => a.id),
            },
          }, null, 2),
        }],
      };
    }
  );

  return { server, services };
}

/**
 * Start the MCP server
 */
async function main() {
  const { server, services } = await createServer();

  // Start heartbeat interval to clean up stale agents
  const heartbeatInterval = setInterval(async () => {
    await services.agentRegistry.markStaleAgentsOffline(config.heartbeatTimeout || 120000);
  }, config.heartbeatInterval || 30000);

  // Connect to transport
  const transport = new StdioServerTransport();
  await server.connect(transport);

  console.error(`Multi-Agent Coordination Bus MCP Server running on stdio`);
  console.error(`Backend: ${config.backend}`);
  if (config.backend === 'redis') {
    console.error(`Redis URL: ${config.redis?.url}`);
  }
  console.error(`Heartbeat interval: ${config.heartbeatInterval}ms`);
  console.error(`Heartbeat timeout: ${config.heartbeatTimeout}ms`);

  // Handle shutdown
  process.on('SIGINT', async () => {
    clearInterval(heartbeatInterval);
    await services.storage.close();
    process.exit(0);
  });
}

main().catch((error) => {
  console.error('Fatal error running server:', error);
  process.exit(1);
});
