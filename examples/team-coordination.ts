/**
 * Team Coordination Example
 * Demonstrates advanced multi-agent team collaboration
 */

import { InMemoryStorage } from '../src/storage/index.js';
import { AgentRegistry } from '../src/agents/registry.js';
import { CapabilityMatcher } from '../src/agents/capabilities.js';
import { MessageRouter } from '../src/messaging/router.js';
import { TaskManager } from '../src/tasks/manager.js';
import { ConsensusService } from '../src/consensus/voting.js';
import { StateService } from '../src/state/store.js';

async function main() {
  console.log('=== Team Coordination Example ===\n');

  // Initialize services
  const storage = new InMemoryStorage();
  await storage.initialize();

  const agentRegistry = new AgentRegistry(storage);
  const capabilityMatcher = new CapabilityMatcher(agentRegistry);
  const messageRouter = new MessageRouter(storage);
  const taskManager = new TaskManager(storage);
  const consensusService = new ConsensusService(storage);
  const stateService = new StateService(storage);

  // Register team members
  console.log('1. Building the team...\n');

  const team = [
    {
      agentId: 'planner',
      capabilities: ['planning', 'architecture'],
      metadata: { role: 'Team Lead', model: 'claude-opus-4-6' },
    },
    {
      agentId: 'researcher',
      capabilities: ['research', 'analysis', 'documentation'],
      metadata: { role: 'Researcher', model: 'claude-opus-4-6' },
    },
    {
      agentId: 'coder',
      capabilities: ['coding', 'typescript', 'testing'],
      metadata: { role: 'Developer', model: 'claude-opus-4-6' },
    },
    {
      agentId: 'reviewer',
      capabilities: ['review', 'quality-assurance'],
      metadata: { role: 'Code Reviewer', model: 'claude-opus-4-6' },
    },
  ];

  for (const member of team) {
    await agentRegistry.register(member);
    console.log(`   Registered ${member.metadata.role}: ${member.agentId}`);
    console.log(`   Capabilities: ${member.capabilities.join(', ')}`);
    console.log();
  }

  // Capability matching
  console.log('2. Analyzing team capabilities...\n');

  const allCapabilities = await capabilityMatcher.getAllCapabilities();
  console.log(`   Team capabilities: ${allCapabilities.join(', ')}\n`);

  // Find best match for a complex task
  console.log('3. Finding best agent for task...\n');

  const match = await capabilityMatcher.findBestMatch(
    ['coding', 'typescript', 'testing'],
    { status: 'active' }
  );

  if (match) {
    console.log(`   Best match: ${match.agent.id} (${match.agent.metadata.role})`);
    console.log(`   Match score: ${(match.score * 100).toFixed(0)}%`);
    console.log(`   Matched capabilities: ${match.matchedCapabilities.join(', ')}`);
    if (match.missingCapabilities.length > 0) {
      console.log(`   Missing capabilities: ${match.missingCapabilities.join(', ')}`);
    }
  }
  console.log();

  // Create a project workflow with tasks
  console.log('4. Creating project tasks...\n');

  const tasks = [
    {
      task: 'Research existing MCP server patterns',
      requiredCapabilities: ['research'],
    },
    {
      task: 'Design architecture for coordination bus',
      requiredCapabilities: ['planning', 'architecture'],
    },
    {
      task: 'Implement TypeScript interfaces',
      requiredCapabilities: ['coding', 'typescript'],
    },
    {
      task: 'Write unit tests',
      requiredCapabilities: ['testing'],
    },
    {
      task: 'Review implementation',
      requiredCapabilities: ['review'],
    },
  ];

  const createdTasks = [];
  for (const t of tasks) {
    const task = await taskManager.create({
      ...t,
      priority: 'normal',
    });
    createdTasks.push(task);
    console.log(`   Created task: ${task.taskId} - ${t.task}`);
  }
  console.log();

  // Auto-assign tasks
  console.log('5. Auto-assigning tasks to team...\n');

  const agents = await agentRegistry.getAllAgents();
  const agentInfo = agents
    .filter(a => a.status === 'active')
    .map(a => ({ id: a.id, capabilities: a.capabilities }));

  const assignedCount = await taskManager.autoAssign(agentInfo, {
    maxTasksPerAgent: 3,
    maxTasksToAssign: 100,
  });

  console.log(`   Assigned ${assignedCount} tasks\n`);

  // Show task assignments
  for (const agent of agents) {
    const agentTasks = await taskManager.getTasksForAgent(agent.id);
    if (agentTasks.length > 0) {
      console.log(`   ${agent.id} (${agent.metadata.role}):`);
      for (const t of agentTasks) {
        console.log(`     - ${t.task} [${t.status}]`);
      }
    }
  }
  console.log();

  // Broadcast team announcement
  console.log('6. Broadcasting team announcement...\n');

  const teamMembers = agents.map(a => a.id);
  const broadcast = await messageRouter.broadcast(
    'planner',
    { type: 'announcement', message: 'Project kickoff meeting in 5 minutes!' },
    teamMembers.filter(id => id !== 'planner')
  );

  console.log(`   Broadcast to ${broadcast.length} team members\n`);

  // Topic-based communication
  console.log('7. Setting up topic subscriptions...\n');

  await messageRouter.subscribe('coder', 'code-review');
  await messageRouter.subscribe('reviewer', 'code-review');
  await messageRouter.subscribe('reviewer', 'quality-alerts');

  const reviewMsg = await messageRouter.publish(
    'coder',
    'code-review',
    { type: 'review-request', pr: 'PR-123', files: ['server.ts'] }
  );

  console.log(`   Published to code-review topic: ${reviewMsg.length} subscribers notified\n`);

  // Consensus decision making
  console.log('8. Team decision making...\n');

  const vote = await consensusService.propose({
    proposal: 'Should we use Redis or in-memory storage for production?',
    options: ['Redis', 'In-memory', 'Hybrid approach'],
    participants: teamMembers,
    createdBy: 'planner',
  });

  console.log(`   Created vote: ${vote.voteId}`);

  // Cast votes
  for (const member of teamMembers) {
    const choices = ['Redis', 'In-memory', 'Hybrid approach'];
    const choice = choices[Math.floor(Math.random() * choices.length)];

    await consensusService.castVote({
      voteId: vote.voteId,
      agentId: member,
      choice,
    });
    console.log(`   ${member} voted for: ${choice}`);
  }

  // Get consensus
  const consensus = await consensusService.getConsensus(vote.voteId, {
    threshold: 'majority',
  });

  console.log(`\n   Consensus: ${consensus.consensus || 'None'}`);
  console.log(`   Agreement: ${(consensus.agreement * 100).toFixed(0)}%`);
  console.log(`   Breakdown:`, consensus.breakdown);
  console.log();

  // Shared state management
  console.log('9. Managing shared project state...\n');

  await stateService.set({
    key: 'project.status',
    value: 'in-development',
    createdBy: 'planner',
  });
  console.log('   Set project status: in-development');

  await stateService.set({
    key: 'project.phase',
    value: 'implementation',
    createdBy: 'planner',
  });
  console.log('   Set project phase: implementation');

  const projectStatus = await stateService.get({ key: 'project.status' });
  console.log(`   Read project status: ${projectStatus.value} (v${projectStatus.version})`);

  const allKeys = await stateService.getKeys();
  console.log(`   All state keys: ${allKeys.join(', ')}`);
  console.log();

  // Watch state changes
  console.log('10. Setting up state watchers...\n');

  let watchCount = 0;
  await stateService.watch(
    { key: 'project.status', agentId: 'coder' },
    async (key, value, version) => {
      watchCount++;
      console.log(`   Watcher notified: ${key} = ${value} (v${version})`);
    }
  );

  // Trigger state change
  await stateService.set({
    key: 'project.status',
    value: 'testing',
    createdBy: 'planner',
  });

  console.log();

  // Get final statistics
  console.log('11. Final statistics...\n');

  const allAgents = await agentRegistry.getAllAgents();
  const taskStats = await taskManager.getStats();
  const voteStats = await consensusService.getStats();
  const stateStats = await stateService.getStats();

  console.log('   Agents:');
  for (const agent of allAgents) {
    console.log(`     ${agent.id}: ${agent.status}`);
  }

  console.log('\n   Tasks:');
  console.log(`     Total: ${taskStats.total}`);
  console.log(`     By status:`, taskStats.byStatus);

  console.log('\n   Votes:');
  console.log(`     Total: ${voteStats.total}`);
  console.log(`     Active: ${voteStats.active}`);
  console.log(`     Completed: ${voteStats.completed}`);

  console.log('\n   State:');
  console.log(`     Keys: ${stateStats.totalKeys}`);
  console.log(`     Watchers: ${stateStats.totalWatchers}`);

  console.log('\n=== Team Coordination Example Complete ===');

  // Cleanup
  await storage.close();
}

main().catch(console.error);
