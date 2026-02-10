/**
 * Task Manager Service
 * Handles task creation, assignment, and tracking
 */

import { v4 as uuidv4 } from 'uuid';
import type { ICoordinationStorage } from '../storage/index.js';
import type {
  Task,
  CreateTaskOptions,
  ClaimTaskOptions,
  CompleteTaskOptions,
  CreateTaskResult,
  ClaimTaskResult,
  CompleteTaskResult,
  TaskStatus,
  MessagePriority,
} from '../types.js';

// Import enums as values
import { TaskStatus as TaskStatusEnum, MessagePriority as MessagePriorityEnum } from '../types.js';

/**
 * Task Manager Service
 */
export class TaskManager {
  private storage: ICoordinationStorage;

  constructor(storage: ICoordinationStorage) {
    this.storage = storage;
  }

  /**
   * Create a new task
   */
  async create(options: CreateTaskOptions): Promise<CreateTaskResult> {
    const now = Date.now();
    const taskId = uuidv4();

    const task: Task = {
      id: taskId,
      task: options.task,
      requiredCapabilities: options.requiredCapabilities,
      assignedTo: options.assignTo,
      status: options.assignTo ? TaskStatusEnum.CLAIMED : TaskStatusEnum.PENDING,
      priority: options.priority || MessagePriorityEnum.NORMAL,
      createdAt: now,
      claimedAt: options.assignTo ? now : undefined,
      metadata: options.metadata,
    };

    await this.storage.createTask(task);

    return {
      taskId,
      assignedTo: options.assignTo || null,
      timestamp: now,
    };
  }

  /**
   * Get a task by ID
   */
  async getTask(taskId: string): Promise<Task | null> {
    return await this.storage.getTask(taskId);
  }

  /**
   * Get all tasks
   */
  async getAllTasks(): Promise<Task[]> {
    return await this.storage.getAllTasks();
  }

  /**
   * Get tasks by status
   */
  async getTasksByStatus(status: TaskStatus): Promise<Task[]> {
    return await this.storage.getTasksByStatus(status);
  }

  /**
   * Get tasks for a specific agent
   */
  async getTasksForAgent(agentId: string): Promise<Task[]> {
    return await this.storage.getTasksForAgent(agentId);
  }

  /**
   * Find pending tasks that match an agent's capabilities
   */
  async findClaimableTasks(capabilities: string[]): Promise<Task[]> {
    return await this.storage.findPendingTasksByCapabilities(capabilities);
  }

  /**
   * Claim a task
   */
  async claim(options: ClaimTaskOptions): Promise<ClaimTaskResult> {
    const task = await this.storage.getTask(options.taskId);

    if (!task) {
      return {
        claimed: false,
        task: null,
      };
    }

    if (task.status !== TaskStatusEnum.PENDING) {
      return {
        claimed: false,
        task: null,
      };
    }

    // Assign task to agent
    await this.storage.assignTask(options.taskId, options.agentId);

    // Get updated task
    const updatedTask = await this.storage.getTask(options.taskId);

    return {
      claimed: true,
      task: updatedTask,
    };
  }

  /**
   * Complete a task
   */
  async complete(options: CompleteTaskOptions): Promise<CompleteTaskResult> {
    const task = await this.storage.getTask(options.taskId);

    if (!task) {
      return {
        completed: false,
        taskId: options.taskId,
        timestamp: Date.now(),
      };
    }

    await this.storage.completeTask(options.taskId, options.result, options.error);

    return {
      completed: true,
      taskId: options.taskId,
      timestamp: Date.now(),
    };
  }

  /**
   * Update task status
   */
  async updateStatus(taskId: string, status: TaskStatus): Promise<void> {
    await this.storage.updateTaskStatus(taskId, status);
  }

  /**
   * Delete a task
   */
  async deleteTask(taskId: string): Promise<boolean> {
    return await this.storage.deleteTask(taskId);
  }

  /**
   * Auto-assign pending tasks to available agents
   * Returns the number of tasks assigned
   */
  async autoAssign(
    agents: Array<{ id: string; capabilities: string[] }>,
    options?: {
      maxTasksPerAgent?: number;
      maxTasksToAssign?: number;
    }
  ): Promise<number> {
    const {
      maxTasksPerAgent = 5,
      maxTasksToAssign = 100,
    } = options || {};

    let assignedCount = 0;

    // Get current workload per agent
    const workloads = new Map<string, number>();
    for (const agent of agents) {
      const tasks = await this.storage.getTasksForAgent(agent.id);
      const activeTasks = tasks.filter(t =>
        t.status === TaskStatusEnum.CLAIMED || t.status === TaskStatusEnum.IN_PROGRESS
      );
      workloads.set(agent.id, activeTasks.length);
    }

    // Get pending tasks
    const allTasks = await this.storage.getAllTasks();
    const pendingTasks = allTasks
      .filter(t => t.status === TaskStatusEnum.PENDING)
      .sort((a, b) => {
        // Sort by priority first
        const priorityOrder = {
          [MessagePriorityEnum.HIGH]: 0,
          [MessagePriorityEnum.NORMAL]: 1,
          [MessagePriorityEnum.LOW]: 2,
        };
        const priorityDiff = priorityOrder[a.priority] - priorityOrder[b.priority];
        if (priorityDiff !== 0) return priorityDiff;
        // Then by creation time
        return a.createdAt - b.createdAt;
      });

    // Try to assign each task
    for (const task of pendingTasks) {
      if (assignedCount >= maxTasksToAssign) break;

      // Find agents with matching capabilities and available capacity
      const availableAgents = agents.filter(agent => {
        const currentLoad = workloads.get(agent.id) || 0;
        const hasCapability = task.requiredCapabilities.some(cap =>
          agent.capabilities.includes(cap)
        );
        return hasCapability && currentLoad < maxTasksPerAgent;
      });

      if (availableAgents.length === 0) continue;

      // Select agent with lowest workload
      const bestAgent = availableAgents.sort((a, b) => {
        const loadA = workloads.get(a.id) || 0;
        const loadB = workloads.get(b.id) || 0;
        return loadA - loadB;
      })[0];

      // Assign task
      await this.storage.assignTask(task.id, bestAgent.id);
      workloads.set(bestAgent.id, (workloads.get(bestAgent.id) || 0) + 1);
      assignedCount++;
    }

    return assignedCount;
  }

  /**
   * Get task statistics
   */
  async getStats(): Promise<{
    total: number;
    byStatus: Record<string, number>;
    byPriority: Record<string, number>;
    oldestPending?: number;
    oldestInProgress?: number;
  }> {
    const allTasks = await this.storage.getAllTasks();

    const stats = {
      total: allTasks.length,
      byStatus: {} as Record<string, number>,
      byPriority: {} as Record<string, number>,
      oldestPending: undefined as number | undefined,
      oldestInProgress: undefined as number | undefined,
    };

    const now = Date.now();
    let oldestPendingTime = 0;
    let oldestInProgressTime = 0;

    for (const task of allTasks) {
      // Count by status
      stats.byStatus[task.status] = (stats.byStatus[task.status] || 0) + 1;

      // Count by priority
      stats.byPriority[task.priority] = (stats.byPriority[task.priority] || 0) + 1;

      // Track oldest pending task
      if (task.status === TaskStatusEnum.PENDING) {
        const age = now - task.createdAt;
        if (age > oldestPendingTime) {
          oldestPendingTime = age;
          stats.oldestPending = age;
        }
      }

      // Track oldest in-progress task
      if (task.status === TaskStatusEnum.IN_PROGRESS && task.claimedAt) {
        const age = now - task.claimedAt;
        if (age > oldestInProgressTime) {
          oldestInProgressTime = age;
          stats.oldestInProgress = age;
        }
      }
    }

    return stats;
  }

  /**
   * Cancel a task
   */
  async cancelTask(taskId: string): Promise<boolean> {
    const task = await this.storage.getTask(taskId);
    if (!task) return false;

    await this.storage.updateTaskStatus(taskId, TaskStatusEnum.CANCELLED);
    return true;
  }

  /**
   * Reassign a task to a different agent
   */
  async reassignTask(taskId: string, newAgentId: string): Promise<boolean> {
    const task = await this.storage.getTask(taskId);
    if (!task) return false;

    await this.storage.assignTask(taskId, newAgentId);
    return true;
  }
}
