/**
 * Agent Capability Matching Service
 * Handles capability discovery and matching
 */

import type { AgentInfo } from '../types.js';
import type { AgentRegistry } from './registry.js';

/**
 * Capability match result with score
 */
export interface CapabilityMatch {
  agent: AgentInfo;
  score: number; // 0-1, higher is better match
  matchedCapabilities: string[];
  missingCapabilities: string[];
}

/**
 * Agent Capability Matching Service
 */
export class CapabilityMatcher {
  private registry: AgentRegistry;

  constructor(registry: AgentRegistry) {
    this.registry = registry;
  }

  /**
   * Find agents that match required capabilities
   * Returns agents sorted by match score
   */
  async findMatches(
    requiredCapabilities: string[],
    options: {
      requireAll?: boolean; // If true, agent must have ALL capabilities
      minMatchCount?: number; // Minimum number of matching capabilities
      status?: AgentInfo['status'];
      limit?: number;
    } = {}
  ): Promise<CapabilityMatch[]> {
    const {
      requireAll = false,
      minMatchCount = 1,
      status,
      limit,
    } = options;

    // Get all agents
    const allAgents = await this.registry.getAllAgents();

    // Filter by status if specified
    let candidates = allAgents;
    if (status) {
      candidates = candidates.filter(a => a.status === status);
    }

    // Calculate matches
    const matches: CapabilityMatch[] = candidates
      .map(agent => this.calculateMatch(agent, requiredCapabilities))
      .filter(match => {
        // Filter based on requirements
        if (requireAll && match.missingCapabilities.length > 0) {
          return false;
        }
        if (match.matchedCapabilities.length < minMatchCount) {
          return false;
        }
        return match.score > 0;
      })
      .sort((a, b) => b.score - a.score); // Sort by score descending

    // Apply limit
    return limit ? matches.slice(0, limit) : matches;
  }

  /**
   * Calculate match score for an agent
   */
  private calculateMatch(agent: AgentInfo, requiredCapabilities: string[]): CapabilityMatch {
    const agentCaps = new Set(agent.capabilities);
    const required = new Set(requiredCapabilities);

    const matchedCapabilities: string[] = [];
    const missingCapabilities: string[] = [];

    for (const cap of requiredCapabilities) {
      if (agentCaps.has(cap)) {
        matchedCapabilities.push(cap);
      } else {
        missingCapabilities.push(cap);
      }
    }

    // Score: percentage of required capabilities that the agent has
    const score = requiredCapabilities.length > 0
      ? matchedCapabilities.length / requiredCapabilities.length
      : 0;

    return {
      agent,
      score,
      matchedCapabilities,
      missingCapabilities,
    };
  }

  /**
   * Find best matching agent for required capabilities
   */
  async findBestMatch(
    requiredCapabilities: string[],
    options: {
      requireAll?: boolean;
      status?: AgentInfo['status'];
    } = {}
  ): Promise<CapabilityMatch | null> {
    const matches = await this.findMatches(requiredCapabilities, {
      ...options,
      limit: 1,
    });

    return matches.length > 0 ? matches[0] : null;
  }

  /**
   * Get all unique capabilities across all agents
   */
  async getAllCapabilities(): Promise<string[]> {
    const agents = await this.registry.getAllAgents();
    const capabilities = new Set<string>();

    for (const agent of agents) {
      for (const cap of agent.capabilities) {
        capabilities.add(cap);
      }
    }

    return Array.from(capabilities).sort();
  }

  /**
   * Get agents grouped by capability
   */
  async getAgentsByCapability(): Promise<Map<string, AgentInfo[]>> {
    const agents = await this.registry.getAllAgents();
    const byCapability = new Map<string, AgentInfo[]>();

    for (const agent of agents) {
      for (const cap of agent.capabilities) {
        if (!byCapability.has(cap)) {
          byCapability.set(cap, []);
        }
        byCapability.get(cap)!.push(agent);
      }
    }

    return byCapability;
  }

  /**
   * Suggest agents for collaboration based on complementary capabilities
   */
  async suggestTeam(
    requiredCapabilities: string[],
    teamSize: number
  ): Promise<AgentInfo[]> {
    if (requiredCapabilities.length === 0 || teamSize === 0) {
      return [];
    }

    // Find best match for each capability
    const team = new Set<string>();
    const remainingCapabilities = [...requiredCapabilities];

    while (team.size < teamSize && remainingCapabilities.length > 0) {
      const cap = remainingCapabilities.shift()!;

      // Find agents that have this capability but aren't already in the team
      const agentsWithCap = await this.registry.discover({
        capability: cap,
        status: 'active',
      });

      // Prefer agents with more capabilities
      const bestAgent = agentsWithCap.agents
        .filter(a => !team.has(a.id))
        .sort((a, b) => b.capabilities.length - a.capabilities.length)[0];

      if (bestAgent) {
        team.add(bestAgent.id);
      }
    }

    // Return full agent info
    const teamAgents: AgentInfo[] = [];
    for (const agentId of team) {
      const agent = await this.registry.getAgent(agentId);
      if (agent) {
        teamAgents.push(agent);
      }
    }

    return teamAgents;
  }

  /**
   * Analyze capability coverage across all agents
   */
  async analyzeCoverage(requiredCapabilities: string[]): Promise<{
    coverage: Map<string, number>; // capability -> agent count
    fullyCovered: string[];
    partiallyCovered: string[];
    uncovered: string[];
    totalAgents: number;
  }> {
    const allAgents = await this.registry.getAllAgents();
    const coverage = new Map<string, number>();

    // Count agents per capability
    for (const cap of requiredCapabilities) {
      let count = 0;
      for (const agent of allAgents) {
        if (agent.capabilities.includes(cap)) {
          count++;
        }
      }
      coverage.set(cap, count);
    }

    const fullyCovered: string[] = [];
    const partiallyCovered: string[] = [];
    const uncovered: string[] = [];

    for (const [cap, count] of coverage.entries()) {
      if (count === 0) {
        uncovered.push(cap);
      } else if (count >= allAgents.length) {
        fullyCovered.push(cap);
      } else {
        partiallyCovered.push(cap);
      }
    }

    return {
      coverage,
      fullyCovered,
      partiallyCovered,
      uncovered,
      totalAgents: allAgents.length,
    };
  }
}
