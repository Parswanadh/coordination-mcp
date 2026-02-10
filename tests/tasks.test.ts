/**
 * Task Management Tests
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { InMemoryStorage } from '../src/storage/index.js';
import { TaskManager } from '../src/tasks/manager.js';
import { AgentRegistry } from '../src/agents/registry.js';
import { TaskStatus, MessagePriority } from '../src/types.js';

describe('Task Manager', () => {
  let storage: InMemoryStorage;
  let taskManager: TaskManager;
  let agentRegistry: AgentRegistry;

  beforeEach(async () => {
    storage = new InMemoryStorage();
    await storage.initialize();
    taskManager = new TaskManager(storage);
    agentRegistry = new AgentRegistry(storage);

    // Register test agents
    await agentRegistry.register({
      agentId: 'agent-a',
      capabilities: ['coding', 'typescript'],
    });
    await agentRegistry.register({
      agentId: 'agent-b',
      capabilities: ['research', 'analysis'],
    });
  });

  describe('create', () => {
    it('should create a new task', async () => {
      const result = await taskManager.create({
        task: 'Write TypeScript code',
        requiredCapabilities: ['coding', 'typescript'],
      });

      expect(result.taskId).toBeTruthy();
      expect(result.assignedTo).toBeNull();
    });

    it('should assign task if agent specified', async () => {
      const result = await taskManager.create({
        task: 'Do research',
        requiredCapabilities: ['research'],
        assignTo: 'agent-b',
      });

      expect(result.assignedTo).toBe('agent-b');

      const task = await taskManager.getTask(result.taskId);
      expect(task?.status).toBe(TaskStatus.CLAIMED);
    });

    it('should set task priority', async () => {
      const result = await taskManager.create({
        task: 'Urgent task',
        requiredCapabilities: ['coding'],
        priority: MessagePriority.HIGH,
      });

      const task = await taskManager.getTask(result.taskId);
      expect(task?.priority).toBe(MessagePriority.HIGH);
    });
  });

  describe('claim', () => {
    it('should claim a pending task', async () => {
      const task = await taskManager.create({
        task: 'Write code',
        requiredCapabilities: ['coding'],
      });

      const result = await taskManager.claim({
        taskId: task.taskId,
        agentId: 'agent-a',
      });

      expect(result.claimed).toBe(true);
      expect(result.task?.assignedTo).toBe('agent-a');
    });

    it('should not claim already claimed task', async () => {
      const task = await taskManager.create({
        task: 'Write code',
        requiredCapabilities: ['coding'],
      });

      await taskManager.claim({
        taskId: task.taskId,
        agentId: 'agent-a',
      });

      const result = await taskManager.claim({
        taskId: task.taskId,
        agentId: 'agent-b',
      });

      expect(result.claimed).toBe(false);
    });

    it('should not claim non-existent task', async () => {
      const result = await taskManager.claim({
        taskId: 'non-existent',
        agentId: 'agent-a',
      });

      expect(result.claimed).toBe(false);
    });
  });

  describe('complete', () => {
    it('should complete a task with result', async () => {
      const task = await taskManager.create({
        task: 'Write code',
        requiredCapabilities: ['coding'],
      });

      const result = await taskManager.complete({
        taskId: task.taskId,
        result: { files: ['code.ts'] },
      });

      expect(result.completed).toBe(true);

      const updatedTask = await taskManager.getTask(task.taskId);
      expect(updatedTask?.status).toBe(TaskStatus.COMPLETED);
      expect(updatedTask?.result).toEqual({ files: ['code.ts'] });
    });

    it('should mark task as failed on error', async () => {
      const task = await taskManager.create({
        task: 'Write code',
        requiredCapabilities: ['coding'],
      });

      await taskManager.complete({
        taskId: task.taskId,
        error: 'Failed to write code',
      });

      const updatedTask = await taskManager.getTask(task.taskId);
      expect(updatedTask?.status).toBe(TaskStatus.FAILED);
      expect(updatedTask?.error).toBe('Failed to write code');
    });
  });

  describe('findClaimableTasks', () => {
    beforeEach(async () => {
      await taskManager.create({
        task: 'Write TypeScript code',
        requiredCapabilities: ['coding', 'typescript'],
      });
      await taskManager.create({
        task: 'Do research',
        requiredCapabilities: ['research'],
      });
      await taskManager.create({
        task: 'Analyze data',
        requiredCapabilities: ['analysis'],
      });
    });

    it('should find tasks matching agent capabilities', async () => {
      const tasks = await taskManager.findClaimableTasks(['coding', 'typescript']);

      expect(tasks).toHaveLength(1);
      expect(tasks[0].task).toContain('TypeScript');
    });

    it('should prioritize by task priority', async () => {
      await taskManager.create({
        task: 'Low priority task',
        requiredCapabilities: ['coding'],
        priority: MessagePriority.LOW,
      });
      await taskManager.create({
        task: 'High priority task',
        requiredCapabilities: ['coding'],
        priority: MessagePriority.HIGH,
      });

      const tasks = await taskManager.findClaimableTasks(['coding']);

      expect(tasks[0].task).toContain('High priority');
    });
  });

  describe('autoAssign', () => {
    it('should assign tasks to agents with matching capabilities', async () => {
      await taskManager.create({
        task: 'Write code',
        requiredCapabilities: ['coding'],
      });
      await taskManager.create({
        task: 'Do research',
        requiredCapabilities: ['research'],
      });

      const agents = [
        { id: 'agent-a', capabilities: ['coding', 'typescript'] },
        { id: 'agent-b', capabilities: ['research', 'analysis'] },
      ];

      const assigned = await taskManager.autoAssign(agents);

      expect(assigned).toBeGreaterThan(0);
    });

    it('should respect maxTasksPerAgent limit', async () => {
      // Create many tasks
      for (let i = 0; i < 10; i++) {
        await taskManager.create({
          task: `Task ${i}`,
          requiredCapabilities: ['coding'],
        });
      }

      const agents = [
        { id: 'agent-a', capabilities: ['coding'] },
      ];

      const assigned = await taskManager.autoAssign(agents, {
        maxTasksPerAgent: 3,
      });

      expect(assigned).toBe(3);
    });
  });
});
