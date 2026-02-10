/**
 * Configuration management for the Multi-Agent Coordination Bus MCP Server
 */

import dotenv from 'dotenv';
import type { CoordinationConfig } from './types.js';

dotenv.config();

/**
 * Application configuration
 */
export const config: CoordinationConfig = {
  // Storage backend
  backend: (process.env.COORDINATION_BACKEND as 'memory' | 'redis') || 'memory',

  // Redis configuration
  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
    keyPrefix: process.env.REDIS_KEY_PREFIX || 'coordination:',
  },

  // Time-to-live settings (milliseconds)
  messageTTL: parseInt(process.env.MESSAGE_TTL || '86400000', 10),      // 24 hours
  taskTTL: parseInt(process.env.TASK_TTL || '604800000', 10),            // 7 days
  stateTTL: parseInt(process.env.STATE_TTL || '2592000000', 10),         // 30 days

  // Heartbeat settings (milliseconds)
  heartbeatInterval: parseInt(process.env.HEARTBEAT_INTERVAL || '30000', 10),   // 30 seconds
  heartbeatTimeout: parseInt(process.env.HEARTBEAT_TIMEOUT || '120000', 10),    // 2 minutes
};

/**
 * MCP Server Configuration
 */
export const mcpConfig = {
  name: process.env.MCP_SERVER_NAME || 'multi-agent-coordination-bus',
  version: process.env.MCP_SERVER_VERSION || '1.0.0',
};

/**
 * Validate configuration
 */
export function validateConfig(): void {
  if (config.backend === 'redis' && !config.redis?.url) {
    throw new Error('Redis backend requires REDIS_URL environment variable');
  }
}

/**
 * Get Redis connection URL with authentication if provided
 */
export function getRedisUrl(): string {
  return config.redis?.url || 'redis://localhost:6379';
}

/**
 * Get Redis key prefix
 */
export function getRedisKeyPrefix(): string {
  return config.redis?.keyPrefix || 'coordination:';
}

/**
 * Build a full Redis key with prefix
 */
export function buildRedisKey(type: string, identifier: string): string {
  return `${getRedisKeyPrefix()}${type}:${identifier}`;
}

/**
 * Validate configuration on import
 */
try {
  validateConfig();
} catch (error) {
  console.warn('Configuration validation warning:', error);
}
