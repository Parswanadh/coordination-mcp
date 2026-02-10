/**
 * MCP Tool Definitions and Handlers
 * Defines all tools for the Multi-Agent Coordination Bus MCP Server
 */

import { z } from 'zod';

/**
 * Input schemas for all tools
 */

// Agent Registration
export const AgentRegisterInputSchema = z.object({
  agentId: z.string().describe('Unique identifier for the agent'),
  capabilities: z.array(z.string()).describe('List of capabilities the agent provides'),
  metadata: z.object({
    role: z.string().optional().describe('Agent role (e.g., "researcher", "coder")'),
    model: z.string().optional().describe('Model used by the agent'),
    specialization: z.string().optional().describe('Agent specialization'),
    version: z.string().optional().describe('Agent version'),
  }).optional().describe('Additional metadata about the agent'),
});

export const AgentDiscoverInputSchema = z.object({
  capability: z.string().optional().describe('Filter by capability'),
  status: z.enum(['active', 'idle', 'offline']).optional().describe('Filter by status'),
  limit: z.number().optional().describe('Maximum number of results'),
});

// Message Passing
export const SendMessageInputSchema = z.object({
  from: z.string().describe('Sender agent ID'),
  to: z.string().describe('Recipient agent ID'),
  message: z.any().describe('Message content (any JSON-serializable value)'),
  priority: z.enum(['low', 'normal', 'high']).optional().default('normal').describe('Message priority'),
  conversationId: z.string().optional().describe('Conversation ID for threading'),
  replyTo: z.string().optional().describe('Message ID this is replying to'),
  metadata: z.record(z.string(), z.any()).optional().describe('Additional metadata'),
});

export const ReceiveMessagesInputSchema = z.object({
  agentId: z.string().describe('Agent ID to receive messages for'),
  limit: z.number().optional().default(50).describe('Maximum number of messages'),
  includeDelivered: z.boolean().optional().default(false).describe('Include already delivered messages'),
  includeRead: z.boolean().optional().default(false).describe('Include already read messages'),
});

export const BroadcastMessageInputSchema = z.object({
  from: z.string().describe('Sender agent ID'),
  message: z.any().describe('Message content'),
  recipientIds: z.array(z.string()).describe('List of recipient agent IDs'),
  priority: z.enum(['low', 'normal', 'high']).optional().default('normal').describe('Message priority'),
  conversationId: z.string().optional().describe('Conversation ID for threading'),
});

export const PublishMessageInputSchema = z.object({
  from: z.string().describe('Sender agent ID'),
  topic: z.string().describe('Topic to publish to'),
  message: z.any().describe('Message content'),
  priority: z.enum(['low', 'normal', 'high']).optional().default('normal').describe('Message priority'),
});

export const SubscribeTopicInputSchema = z.object({
  agentId: z.string().describe('Agent ID to subscribe'),
  topic: z.string().describe('Topic to subscribe to'),
});

export const UnsubscribeTopicInputSchema = z.object({
  agentId: z.string().describe('Agent ID to unsubscribe'),
  topic: z.string().optional().describe('Topic to unsubscribe from (omit for all topics)'),
});

// Task Distribution
export const CreateTaskInputSchema = z.object({
  task: z.string().describe('Task description'),
  requiredCapabilities: z.array(z.string()).describe('Capabilities required to complete the task'),
  assignTo: z.string().optional().describe('Specific agent to assign to'),
  priority: z.enum(['low', 'normal', 'high']).optional().default('normal').describe('Task priority'),
  metadata: z.record(z.string(), z.any()).optional().describe('Additional metadata'),
});

export const ClaimTaskInputSchema = z.object({
  taskId: z.string().describe('Task ID to claim'),
  agentId: z.string().describe('Agent ID claiming the task'),
});

export const CompleteTaskInputSchema = z.object({
  taskId: z.string().describe('Task ID to complete'),
  result: z.any().optional().describe('Task result'),
  error: z.string().optional().describe('Error message if task failed'),
});

export const GetTaskInputSchema = z.object({
  taskId: z.string().describe('Task ID to retrieve'),
});

export const ListTasksInputSchema = z.object({
  agentId: z.string().optional().describe('Filter by agent ID'),
  status: z.enum(['pending', 'claimed', 'in_progress', 'completed', 'failed', 'cancelled']).optional().describe('Filter by status'),
  limit: z.number().optional().describe('Maximum number of results'),
});

export const AutoAssignTasksInputSchema = z.object({
  maxTasksPerAgent: z.number().optional().default(5).describe('Maximum tasks to assign per agent'),
  maxTasksToAssign: z.number().optional().default(100).describe('Maximum total tasks to assign'),
});

// Consensus & Voting
export const ProposeVoteInputSchema = z.object({
  proposal: z.string().describe('Proposal description'),
  options: z.array(z.string()).min(2).describe('Voting options (at least 2)'),
  participants: z.array(z.string()).describe('Agent IDs that can vote'),
  createdBy: z.string().describe('Agent ID creating the proposal'),
  threshold: z.enum(['majority', 'unanimous', 'supermajority', 'plurality']).optional().default('majority').describe('Consensus threshold'),
  metadata: z.record(z.string(), z.any()).optional().describe('Additional metadata'),
});

export const CastVoteInputSchema = z.object({
  voteId: z.string().describe('Vote proposal ID'),
  agentId: z.string().describe('Agent ID casting the vote'),
  choice: z.string().describe('Selected option'),
});

export const GetConsensusInputSchema = z.object({
  voteId: z.string().describe('Vote proposal ID'),
  threshold: z.enum(['majority', 'unanimous', 'supermajority', 'plurality']).optional().default('majority').describe('Consensus threshold'),
});

export const CompleteVoteInputSchema = z.object({
  voteId: z.string().describe('Vote proposal ID to complete'),
});

export const ListVotesInputSchema = z.object({
  status: z.enum(['active', 'completed', 'cancelled']).optional().describe('Filter by status'),
  participant: z.string().optional().describe('Filter by participant agent ID'),
  creator: z.string().optional().describe('Filter by creator agent ID'),
});

// Shared State
export const StateGetInputSchema = z.object({
  key: z.string().describe('State key'),
  version: z.number().optional().describe('Specific version to retrieve'),
});

export const StateSetInputSchema = z.object({
  key: z.string().describe('State key'),
  value: z.any().describe('State value (any JSON-serializable value)'),
  requireVersion: z.number().optional().describe('Required version for optimistic locking'),
  createdBy: z.string().describe('Agent ID making the change'),
});

export const StateDeleteInputSchema = z.object({
  key: z.string().describe('State key to delete'),
});

export const StateWatchInputSchema = z.object({
  key: z.string().describe('State key to watch'),
  agentId: z.string().describe('Agent ID watching the key'),
});

export const StateUnwatchInputSchema = z.object({
  key: z.string().describe('State key to unwatch'),
  agentId: z.string().describe('Agent ID to unwatch'),
});

export const StateGetKeysInputSchema = z.object({});

// Utility
export const HeartbeatInputSchema = z.object({
  agentId: z.string().describe('Agent ID'),
  status: z.enum(['active', 'idle', 'offline']).optional().default('active').describe('Agent status'),
});

export const GetStatsInputSchema = z.object({});

export const CleanupInputSchema = z.object({
  dryRun: z.boolean().optional().default(false).describe('Preview without deleting'),
});

/**
 * Tool annotations for better client-side behavior
 */
export const ToolAnnotations = {
  readOnly: new Set<string>([
    'agent_discover',
    'receive_messages',
    'get_task',
    'list_tasks',
    'get_consensus',
    'list_votes',
    'state_get',
    'state_get_keys',
    'get_stats',
  ]),

  idempotent: new Set<string>([
    'agent_register',
    'receive_messages',
    'get_task',
    'list_tasks',
    'get_consensus',
    'list_votes',
    'state_get',
    'state_get_keys',
    'get_stats',
    'heartbeat',
  ]),

  destructive: new Set<string>([
    'state_delete',
    'cleanup',
  ]),
};

/**
 * Get annotation flags for a tool
 */
export function getToolAnnotations(toolName: string) {
  return {
    readOnlyHint: ToolAnnotations.readOnly.has(toolName),
    idempotentHint: ToolAnnotations.idempotent.has(toolName),
    destructiveHint: ToolAnnotations.destructive.has(toolName),
  };
}
