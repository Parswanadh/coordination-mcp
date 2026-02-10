/**
 * Input Validation Utilities for Coordination MCP Server
 * Prevents injection attacks and validates user input
 */

/**
 * Maximum lengths for various inputs
 */
const MAX_AGENT_ID_LENGTH = 64;
const MAX_TASK_ID_LENGTH = 64;
const MAX_VOTE_ID_LENGTH = 64;
const MAX_MESSAGE_LENGTH = 10000;
const MAX_TASK_DESCRIPTION_LENGTH = 5000;
const MAX_TAGS_COUNT = 20;
const MAX_CAPABILITIES_COUNT = 50;

/**
 * Validate agent ID format
 * Prevents injection and ensures valid format
 */
export function validateAgentId(agentId: unknown): string {
  if (!agentId || typeof agentId !== 'string') {
    throw new Error('Agent ID must be a non-empty string');
  }

  const trimmed = agentId.trim();

  if (trimmed.length === 0) {
    throw new Error('Agent ID cannot be empty');
  }

  if (trimmed.length > MAX_AGENT_ID_LENGTH) {
    throw new Error(`Agent ID must be ${MAX_AGENT_ID_LENGTH} characters or less`);
  }

  // Allow alphanumeric with hyphens and underscores
  if (!/^[a-zA-Z0-9_-]+$/.test(trimmed)) {
    throw new Error(`Invalid agent ID format: ${trimmed}`);
  }

  return trimmed;
}

/**
 * Validate task ID format
 */
export function validateTaskId(taskId: unknown): string {
  if (!taskId || typeof taskId !== 'string') {
    throw new Error('Task ID must be a non-empty string');
  }

  const trimmed = taskId.trim();

  if (trimmed.length === 0) {
    throw new Error('Task ID cannot be empty');
  }

  if (trimmed.length > MAX_TASK_ID_LENGTH) {
    throw new Error(`Task ID must be ${MAX_TASK_ID_LENGTH} characters or less`);
  }

  // Allow alphanumeric with hyphens and underscores
  if (!/^[a-zA-Z0-9_-]+$/.test(trimmed)) {
    throw new Error(`Invalid task ID format: ${trimmed}`);
  }

  return trimmed;
}

/**
 * Validate vote ID format
 */
export function validateVoteId(voteId: unknown): string {
  if (!voteId || typeof voteId !== 'string') {
    throw new Error('Vote ID must be a non-empty string');
  }

  const trimmed = voteId.trim();

  if (trimmed.length === 0) {
    throw new Error('Vote ID cannot be empty');
  }

  if (trimmed.length > MAX_VOTE_ID_LENGTH) {
    throw new Error(`Vote ID must be ${MAX_VOTE_ID_LENGTH} characters or less`);
  }

  // Allow alphanumeric with hyphens and underscores
  if (!/^[a-zA-Z0-9_-]+$/.test(trimmed)) {
    throw new Error(`Invalid vote ID format: ${trimmed}`);
  }

  return trimmed;
}

/**
 * Validate message content
 */
export function validateMessage(message: unknown): string {
  if (!message || typeof message !== 'string') {
    throw new Error('Message must be a non-empty string');
  }

  const trimmed = message.trim();

  if (trimmed.length === 0) {
    throw new Error('Message cannot be empty');
  }

  if (trimmed.length > MAX_MESSAGE_LENGTH) {
    throw new Error(`Message exceeds maximum length of ${MAX_MESSAGE_LENGTH} characters`);
  }

  // Remove null bytes
  const sanitized = trimmed.replace(/\0/g, '');

  return sanitized;
}

/**
 * Validate task description
 */
export function validateTaskDescription(task: unknown): string {
  if (!task || typeof task !== 'string') {
    throw new Error('Task description must be a non-empty string');
  }

  const trimmed = task.trim();

  if (trimmed.length === 0) {
    throw new Error('Task description cannot be empty');
  }

  if (trimmed.length > MAX_TASK_DESCRIPTION_LENGTH) {
    throw new Error(`Task description exceeds maximum length of ${MAX_TASK_DESCRIPTION_LENGTH} characters`);
  }

  return trimmed;
}

/**
 * Validate capabilities array
 */
export function validateCapabilities(capabilities: unknown): string[] {
  if (!Array.isArray(capabilities)) {
    throw new Error('Capabilities must be an array');
  }

  if (capabilities.length === 0) {
    throw new Error('At least one capability is required');
  }

  if (capabilities.length > MAX_CAPABILITIES_COUNT) {
    throw new Error(`Cannot have more than ${MAX_CAPABILITIES_COUNT} capabilities`);
  }

  const sanitized: string[] = [];

  for (const cap of capabilities) {
    if (typeof cap !== 'string') {
      throw new Error('All capabilities must be strings');
    }

    const trimmed = cap.trim();

    if (trimmed.length === 0) {
      continue; // Skip empty capabilities
    }

    if (trimmed.length > 100) {
      throw new Error(`Capability "${trimmed}" exceeds maximum length of 100 characters`);
    }

    // Check for suspicious patterns
    if (/[\x00-\x1F\x7F]/.test(trimmed)) {
      throw new Error(`Capability contains invalid characters: ${trimmed}`);
    }

    sanitized.push(trimmed);
  }

  if (sanitized.length === 0) {
    throw new Error('At least one valid capability is required');
  }

  return sanitized;
}

/**
 * Validate recipient IDs array
 */
export function validateRecipientIds(recipientIds: unknown): string[] {
  if (!Array.isArray(recipientIds)) {
    throw new Error('Recipient IDs must be an array');
  }

  if (recipientIds.length === 0) {
    throw new Error('At least one recipient is required');
  }

  if (recipientIds.length > 100) {
    throw new Error('Cannot have more than 100 recipients');
  }

  const sanitized: string[] = [];

  for (const id of recipientIds) {
    if (typeof id !== 'string') {
      throw new Error('All recipient IDs must be strings');
    }

    sanitized.push(validateAgentId(id));
  }

  return sanitized;
}

/**
 * Validate priority value
 */
export function validatePriority(priority: unknown): 'low' | 'normal' | 'high' {
  if (priority === undefined || priority === null) {
    return 'normal'; // Default
  }

  if (typeof priority !== 'string') {
    throw new Error('Priority must be a string');
  }

  const validPriorities = ['low', 'normal', 'high'];

  if (!validPriorities.includes(priority)) {
    throw new Error(`Priority must be one of: ${validPriorities.join(', ')}`);
  }

  return priority as 'low' | 'normal' | 'high';
}

/**
 * Validate status value
 */
export function validateStatus(status: unknown): 'active' | 'idle' | 'offline' {
  if (status === undefined || status === null) {
    return 'active'; // Default
  }

  if (typeof status !== 'string') {
    throw new Error('Status must be a string');
  }

  const validStatuses = ['active', 'idle', 'offline'];

  if (!validStatuses.includes(status)) {
    throw new Error(`Status must be one of: ${validStatuses.join(', ')}`);
  }

  return status as 'active' | 'idle' | 'offline';
}

/**
 * Validate task status value
 */
export function validateTaskStatus(status: unknown): string {
  if (status === undefined || status === null) {
    return 'pending'; // Default
  }

  if (typeof status !== 'string') {
    throw new Error('Task status must be a string');
  }

  const validStatuses = [
    'pending',
    'claimed',
    'in_progress',
    'completed',
    'failed',
    'cancelled',
  ];

  if (!validStatuses.includes(status)) {
    throw new Error(`Task status must be one of: ${validStatuses.join(', ')}`);
  }

  return status;
}

/**
 * Validate proposal description
 */
export function validateProposal(proposal: unknown): string {
  if (!proposal || typeof proposal !== 'string') {
    throw new Error('Proposal must be a non-empty string');
  }

  const trimmed = proposal.trim();

  if (trimmed.length === 0) {
    throw new Error('Proposal cannot be empty');
  }

  if (trimmed.length > 1000) {
    throw new Error('Proposal exceeds maximum length of 1000 characters');
  }

  return trimmed;
}

/**
 * Validate voting options
 */
export function validateVotingOptions(options: unknown): string[] {
  if (!Array.isArray(options)) {
    throw new Error('Voting options must be an array');
  }

  if (options.length < 2) {
    throw new Error('At least 2 voting options are required');
  }

  if (options.length > 10) {
    throw new Error('Cannot have more than 10 voting options');
  }

  const sanitized: string[] = [];

  for (const option of options) {
    if (typeof option !== 'string') {
      throw new Error('All voting options must be strings');
    }

    const trimmed = option.trim();

    if (trimmed.length === 0) {
      throw new Error('Voting options cannot be empty');
    }

    if (trimmed.length > 200) {
      throw new Error(`Voting option exceeds maximum length of 200 characters`);
    }

    sanitized.push(trimmed);
  }

  return sanitized;
}

/**
 * Validate threshold value
 */
export function validateThreshold(threshold: unknown): 'majority' | 'unanimous' | 'supermajority' | 'plurality' {
  if (threshold === undefined || threshold === null) {
    return 'majority'; // Default
  }

  if (typeof threshold !== 'string') {
    throw new Error('Threshold must be a string');
  }

  const validThresholds = ['majority', 'unanimous', 'supermajority', 'plurality'];

  if (!validThresholds.includes(threshold)) {
    throw new Error(`Threshold must be one of: ${validThresholds.join(', ')}`);
  }

  return threshold as 'majority' | 'unanimous' | 'supermajority' | 'plurality';
}

/**
 * Validate state key
 */
export function validateStateKey(key: unknown): string {
  if (!key || typeof key !== 'string') {
    throw new Error('State key must be a non-empty string');
  }

  const trimmed = key.trim();

  if (trimmed.length === 0) {
    throw new Error('State key cannot be empty');
  }

  if (trimmed.length > 256) {
    throw new Error('State key exceeds maximum length of 256 characters');
  }

  // Allow alphanumeric with hyphens, underscores, and colons
  if (!/^[a-zA-Z0-9_\-:./]+$/.test(trimmed)) {
    throw new Error(`Invalid state key format: ${trimmed}`);
  }

  return trimmed;
}

/**
 * Validate limit parameter
 */
export function validateLimit(limit: unknown, defaultValue = 50): number {
  if (limit === undefined || limit === null) {
    return defaultValue;
  }

  const num = typeof limit === 'number' ? limit : parseInt(String(limit), 10);

  if (isNaN(num)) {
    throw new Error('Limit must be a valid number');
  }

  if (num < 1) {
    throw new Error('Limit must be at least 1');
  }

  if (num > 1000) {
    throw new Error('Limit cannot exceed 1000');
  }

  return num;
}

/**
 * Validate metadata object
 */
export function validateMetadata(metadata: unknown): Record<string, unknown> {
  if (metadata === undefined || metadata === null) {
    return {};
  }

  if (typeof metadata !== 'object' || Array.isArray(metadata)) {
    throw new Error('Metadata must be an object');
  }

  // Limit metadata size
  const jsonSize = JSON.stringify(metadata).length;
  if (jsonSize > 10000) {
    throw new Error('Metadata exceeds maximum size of 10KB');
  }

  return metadata as Record<string, unknown>;
}

/**
 * Validate conversation ID
 */
export function validateConversationId(conversationId: unknown): string | undefined {
  if (conversationId === undefined || conversationId === null) {
    return undefined;
  }

  if (typeof conversationId !== 'string') {
    throw new Error('Conversation ID must be a string');
  }

  const trimmed = conversationId.trim();

  if (trimmed.length === 0) {
    return undefined;
  }

  if (trimmed.length > 128) {
    throw new Error('Conversation ID exceeds maximum length of 128 characters');
  }

  // Allow alphanumeric with hyphens and underscores
  if (!/^[a-zA-Z0-9_-]+$/.test(trimmed)) {
    throw new Error(`Invalid conversation ID format: ${trimmed}`);
  }

  return trimmed;
}

/**
 * Validate topic name
 */
export function validateTopic(topic: unknown): string {
  if (!topic || typeof topic !== 'string') {
    throw new Error('Topic must be a non-empty string');
  }

  const trimmed = topic.trim();

  if (trimmed.length === 0) {
    throw new Error('Topic cannot be empty');
  }

  if (trimmed.length > 100) {
    throw new Error('Topic exceeds maximum length of 100 characters');
  }

  // Allow alphanumeric with hyphens, underscores, and forward slashes
  if (!/^[a-zA-Z0-9_\-/]+$/.test(trimmed)) {
    throw new Error(`Invalid topic format: ${trimmed}`);
  }

  return trimmed;
}

/**
 * Sanitize error message
 */
export function sanitizeErrorMessage(error: unknown): string {
  if (typeof error === 'string') {
    return error.slice(0, 500);
  }

  if (error instanceof Error) {
    return error.message.slice(0, 500);
  }

  return String(error).slice(0, 500);
}
