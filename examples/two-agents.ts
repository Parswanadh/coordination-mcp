/**
 * Two-Agent Coordination Example
 * Demonstrates basic agent-to-agent communication
 */

import { InMemoryStorage } from '../src/storage/index.js';
import { AgentRegistry } from '../src/agents/registry.js';
import { MessageRouter } from '../src/messaging/router.js';
import { TaskManager } from '../src/tasks/manager.js';

async function main() {
  console.log('=== Two-Agent Coordination Example ===\n');

  // Initialize services
  const storage = new InMemoryStorage();
  await storage.initialize();

  const agentRegistry = new AgentRegistry(storage);
  const messageRouter = new MessageRouter(storage);
  const taskManager = new TaskManager(storage);

  // Register two agents
  console.log('1. Registering agents...');

  const agentA = await agentRegistry.register({
    agentId: 'agent-a',
    capabilities: ['coding', 'typescript'],
    metadata: {
      role: 'developer',
      model: 'claude-opus-4-6',
    },
  });
  console.log(`   Agent A registered: ${agentA.assignedId}`);

  const agentB = await agentRegistry.register({
    agentId: 'agent-b',
    capabilities: ['research', 'analysis'],
    metadata: {
      role: 'researcher',
      model: 'claude-opus-4-6',
    },
  });
  console.log(`   Agent B registered: ${agentB.assignedId}\n`);

  // Discover agents
  console.log('2. Discovering agents...');

  const allAgents = await agentRegistry.discover();
  console.log(`   Total agents: ${allAgents.total}`);
  for (const agent of allAgents.agents) {
    console.log(`   - ${agent.id}: ${agent.metadata.role} (${agent.capabilities.join(', ')})`);
  }
  console.log();

  // Send messages
  console.log('3. Sending messages...');

  const msg1 = await messageRouter.send({
    from: 'agent-a',
    to: 'agent-b',
    message: {
      type: 'request',
      content: 'Can you research MCP server patterns?',
    },
    priority: 'normal',
  });
  console.log(`   Message sent: ${msg1.messageId}`);

  const msg2 = await messageRouter.send({
    from: 'agent-b',
    to: 'agent-a',
    message: {
      type: 'response',
      content: 'I found several patterns for inter-agent communication.',
    },
    priority: 'normal',
    replyTo: msg1.messageId,
  });
  console.log(`   Reply sent: ${msg2.messageId}\n`);

  // Receive messages
  console.log('4. Receiving messages for Agent A...');

  const received = await messageRouter.receive({
    agentId: 'agent-a',
    limit: 10,
  });
  console.log(`   Messages received: ${received.total}`);
  for (const msg of received.messages) {
    console.log(`   - From ${msg.from}: ${JSON.stringify(msg.message)}`);
  }
  console.log();

  // Create and claim tasks
  console.log('5. Creating tasks...');

  const task = await taskManager.create({
    task: 'Implement TypeScript interfaces for the MCP server',
    requiredCapabilities: ['coding', 'typescript'],
    priority: 'high',
  });
  console.log(`   Task created: ${task.taskId}`);

  // Find claimable tasks for agent A
  const claimable = await taskManager.findClaimableTasks(['coding', 'typescript']);
  console.log(`   Claimable tasks for Agent A: ${claimable.length}`);

  if (claimable.length > 0) {
    const claim = await taskManager.claim({
      taskId: claimable[0].id,
      agentId: 'agent-a',
    });
    console.log(`   Task claimed: ${claim.claimed}`);
    console.log(`   Task: ${claim.task?.task}\n`);
  }

  // Complete the task
  console.log('6. Completing task...');

  await taskManager.complete({
    taskId: task.taskId,
    result: {
      files: ['interfaces.ts', 'types.ts'],
      status: 'success',
    },
  });
  console.log(`   Task completed: ${task.taskId}\n`);

  // Get statistics
  console.log('7. Statistics...');

  const stats = await taskManager.getStats();
  console.log(`   Tasks: ${stats.total}`);
  console.log(`   By status:`, stats.byStatus);
  console.log(`   By priority:`, stats.byPriority);
  console.log();

  // Cleanup
  await storage.close();
  console.log('=== Example Complete ===');
}

main().catch(console.error);
