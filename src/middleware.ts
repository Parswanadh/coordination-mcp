/**
 * Validation Middleware for Coordination MCP Handlers
 * Wraps handlers with input validation
 */

import type { McpTool } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  validateAgentId,
  validateTaskId,
  validateVoteId,
  validateCapabilities,
  validateRecipientIds,
  validatePriority,
  validateStatus,
  validateTaskStatus,
  validateProposal,
  validateVotingOptions,
  validateThreshold,
  validateStateKey,
  validateLimit,
  validateMetadata,
  validateConversationId,
  validateTopic,
  validateTaskDescription,
  validateMessage,
  sanitizeErrorMessage,
} from './validation.js';

/**
 * Wraps a handler with validation middleware
 */
function withValidation<TArgs extends Record<string, unknown>, TResult>(
  handler: (args: TArgs) => Promise<TResult>,
  validators: { [K in keyof TArgs]?: (value: unknown) => TArgs[K] }
): (args: unknown) => Promise<TResult> {
  return async (args: unknown) => {
    const validatedArgs = {} as TArgs;

    for (const [key, validator] of Object.entries(validators)) {
      if (validator) {
        const value = (args as Record<string, unknown>)[key];
        try {
          (validatedArgs as Record<string, unknown>)[key] = validator(value);
        } catch (error) {
          throw new Error(`Validation failed for ${key}: ${sanitizeErrorMessage(error)}`);
        }
      } else {
        (validatedArgs as Record<string, unknown>)[key] = (args as Record<string, unknown>)[key];
      }
    }

    return handler(validatedArgs);
  };
}

/**
 * Creates validated tool handlers
 */
export function createValidatedHandlers() {
  return {
    // Agent Registration
    agentRegister: (handler: (args: {
      agentId: string;
      capabilities: string[];
      metadata?: Record<string, unknown>;
    }) => Promise<unknown>) =>
      withValidation(handler, {
        agentId: validateAgentId,
        capabilities: validateCapabilities,
        metadata: validateMetadata,
      }),

    agentDiscover: (handler: (args: {
      capability?: string;
      status?: 'active' | 'idle' | 'offline';
      limit?: number;
    }) => Promise<unknown>) =>
      withValidation(handler, {
        limit: (v) => validateLimit(v, 50),
      }),

    heartbeat: (handler: (args: {
      agentId: string;
      status?: 'active' | 'idle' | 'offline';
    }) => Promise<unknown>) =>
      withValidation(handler, {
        agentId: validateAgentId,
        status: validateStatus,
      }),

    // Messaging
    sendMessage: (handler: (args: {
      from: string;
      to: string;
      message: unknown;
      priority?: 'low' | 'normal' | 'high';
      conversationId?: string;
      replyTo?: string;
      metadata?: Record<string, unknown>;
    }) => Promise<unknown>) =>
      withValidation(handler, {
        from: validateAgentId,
        to: validateAgentId,
        priority: validatePriority,
        conversationId: validateConversationId,
        metadata: validateMetadata,
      }),

    receiveMessages: (handler: (args: {
      agentId: string;
      limit?: number;
      includeDelivered?: boolean;
      includeRead?: boolean;
    }) => Promise<unknown>) =>
      withValidation(handler, {
        agentId: validateAgentId,
        limit: (v) => validateLimit(v, 50),
      }),

    broadcastMessage: (handler: (args: {
      from: string;
      message: unknown;
      recipientIds: string[];
      priority?: 'low' | 'normal' | 'high';
      conversationId?: string;
    }) => Promise<unknown>) =>
      withValidation(handler, {
        from: validateAgentId,
        recipientIds: validateRecipientIds,
        priority: validatePriority,
        conversationId: validateConversationId,
      }),

    publishMessage: (handler: (args: {
      from: string;
      topic: string;
      message: unknown;
      priority?: 'low' | 'normal' | 'high';
    }) => Promise<unknown>) =>
      withValidation(handler, {
        from: validateAgentId,
        topic: validateTopic,
        priority: validatePriority,
      }),

    subscribeTopic: (handler: (args: {
      agentId: string;
      topic: string;
    }) => Promise<unknown>) =>
      withValidation(handler, {
        agentId: validateAgentId,
        topic: validateTopic,
      }),

    unsubscribeTopic: (handler: (args: {
      agentId: string;
      topic?: string;
    }) => Promise<unknown>) =>
      withValidation(handler, {
        agentId: validateAgentId,
      }),

    // Tasks
    createTask: (handler: (args: {
      task: string;
      requiredCapabilities: string[];
      assignTo?: string;
      priority?: 'low' | 'normal' | 'high';
      metadata?: Record<string, unknown>;
    }) => Promise<unknown>) =>
      withValidation(handler, {
        task: validateTaskDescription,
        requiredCapabilities: validateCapabilities,
        assignTo: validateAgentId,
        priority: validatePriority,
        metadata: validateMetadata,
      }),

    claimTask: (handler: (args: {
      taskId: string;
      agentId: string;
    }) => Promise<unknown>) =>
      withValidation(handler, {
        taskId: validateTaskId,
        agentId: validateAgentId,
      }),

    completeTask: (handler: (args: {
      taskId: string;
      result?: unknown;
      error?: string;
    }) => Promise<unknown>) =>
      withValidation(handler, {
        taskId: validateTaskId,
        error: sanitizeErrorMessage,
      }),

    getTask: (handler: (args: {
      taskId: string;
    }) => Promise<unknown>) =>
      withValidation(handler, {
        taskId: validateTaskId,
      }),

    listTasks: (handler: (args: {
      agentId?: string;
      status?: string;
      limit?: number;
    }) => Promise<unknown>) =>
      withValidation(handler, {
        agentId: validateAgentId,
        limit: (v) => validateLimit(v, 100),
      }),

    autoAssignTasks: (handler: (args: {
      maxTasksPerAgent?: number;
      maxTasksToAssign?: number;
    }) => Promise<unknown>) =>
      withValidation(handler, {
        maxTasksPerAgent: (v) => validateLimit(v, 5),
        maxTasksToAssign: (v) => validateLimit(v, 100),
      }),

    // Consensus
    proposeVote: (handler: (args: {
      proposal: string;
      options: string[];
      participants: string[];
      createdBy: string;
      threshold?: 'majority' | 'unanimous' | 'supermajority' | 'plurality';
      metadata?: Record<string, unknown>;
    }) => Promise<unknown>) =>
      withValidation(handler, {
        proposal: validateProposal,
        options: validateVotingOptions,
        participants: validateRecipientIds,
        createdBy: validateAgentId,
        threshold: validateThreshold,
        metadata: validateMetadata,
      }),

    castVote: (handler: (args: {
      voteId: string;
      agentId: string;
      choice: string;
    }) => Promise<unknown>) =>
      withValidation(handler, {
        voteId: validateVoteId,
        agentId: validateAgentId,
      }),

    getConsensus: (handler: (args: {
      voteId: string;
      threshold?: 'majority' | 'unanimous' | 'supermajority' | 'plurality';
    }) => Promise<unknown>) =>
      withValidation(handler, {
        voteId: validateVoteId,
        threshold: validateThreshold,
      }),

    completeVote: (handler: (args: {
      voteId: string;
    }) => Promise<unknown>) =>
      withValidation(handler, {
        voteId: validateVoteId,
      }),

    listVotes: (handler: (args: {
      status?: string;
      participant?: string;
      creator?: string;
    }) => Promise<unknown>) =>
      withValidation(handler, {
        participant: validateAgentId,
        creator: validateAgentId,
      }),

    // State
    stateGet: (handler: (args: {
      key: string;
      version?: number;
    }) => Promise<unknown>) =>
      withValidation(handler, {
        key: validateStateKey,
      }),

    stateSet: (handler: (args: {
      key: string;
      value: unknown;
      requireVersion?: number;
      createdBy: string;
    }) => Promise<unknown>) =>
      withValidation(handler, {
        key: validateStateKey,
        createdBy: validateAgentId,
      }),

    stateDelete: (handler: (args: {
      key: string;
    }) => Promise<unknown>) =>
      withValidation(handler, {
        key: validateStateKey,
      }),
  };
}
