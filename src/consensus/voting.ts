/**
 * Consensus and Voting Service
 * Handles proposals, voting, and consensus calculation
 */

import { v4 as uuidv4 } from 'uuid';
import type { ICoordinationStorage } from '../storage/index.js';
import type {
  VoteProposal,
  ConsensusResult,
  ProposeVoteOptions,
  CastVoteOptions,
  ProposeVoteResult,
  CastVoteResult,
  GetConsensusResult,
} from '../types.js';

/**
 * Consensus threshold types
 */
export type ConsensusThreshold = 'majority' | 'unanimous' | 'supermajority' | 'plurality';

/**
 * Consensus calculation options
 */
export interface ConsensusOptions {
  threshold?: ConsensusThreshold;
  supermajorityRatio?: number; // Default: 2/3
  timeout?: number; // Milliseconds before vote times out
}

/**
 * Consensus and Voting Service
 */
export class ConsensusService {
  private storage: ICoordinationStorage;

  constructor(storage: ICoordinationStorage) {
    this.storage = storage;
  }

  /**
   * Create a new voting proposal
   */
  async propose(options: ProposeVoteOptions): Promise<ProposeVoteResult> {
    const now = Date.now();
    const voteId = uuidv4();

    const proposal: VoteProposal = {
      id: voteId,
      proposal: options.proposal,
      options: options.options,
      participants: options.participants,
      votes: new Map(),
      status: 'active',
      createdAt: now,
      createdBy: options.createdBy,
      metadata: options.metadata,
    };

    await this.storage.createVote(proposal);

    return {
      voteId,
      timestamp: now,
    };
  }

  /**
   * Get a vote proposal
   */
  async getVote(voteId: string): Promise<VoteProposal | null> {
    return await this.storage.getVote(voteId);
  }

  /**
   * Cast a vote on a proposal
   */
  async castVote(options: CastVoteOptions): Promise<CastVoteResult> {
    const proposal = await this.storage.getVote(options.voteId);

    if (!proposal) {
      throw new Error(`Vote proposal ${options.voteId} not found`);
    }

    if (proposal.status !== 'active') {
      throw new Error(`Vote proposal ${options.voteId} is not active`);
    }

    if (!proposal.participants.includes(options.agentId)) {
      throw new Error(`Agent ${options.agentId} is not a participant in this vote`);
    }

    if (!proposal.options.includes(options.choice)) {
      throw new Error(`Invalid choice: ${options.choice}`);
    }

    await this.storage.castVote(options.voteId, options.agentId, options.choice);

    return {
      recorded: true,
      voteId: options.voteId,
      choice: options.choice,
      timestamp: Date.now(),
    };
  }

  /**
   * Calculate consensus for a vote
   */
  async getConsensus(
    voteId: string,
    options: ConsensusOptions = {}
  ): Promise<GetConsensusResult> {
    const proposal = await this.storage.getVote(voteId);

    if (!proposal) {
      throw new Error(`Vote proposal ${voteId} not found`);
    }

    const counts = await this.storage.getVoteCount(voteId);
    const totalVotes = proposal.votes.size;

    // Build breakdown
    const breakdown: Record<string, number> = {};
    for (const [option, count] of counts.entries()) {
      breakdown[option] = count;
    }

    // Find winning option
    const maxCount = Math.max(...counts.values(), 0);
    const winners = Array.from(counts.entries())
      .filter(([_, count]) => count === maxCount)
      .map(([option, _]) => option);

    // Check consensus based on threshold
    const threshold = options.threshold || 'majority';
    const supermajorityRatio = options.supermajorityRatio || 2/3;

    let consensus: string | null = null;
    let agreement = 0;

    if (totalVotes > 0) {
      const winner = winners[0];
      const winnerCount = counts.get(winner) || 0;
      agreement = winnerCount / totalVotes;

      switch (threshold) {
        case 'unanimous':
          consensus = (agreement === 1 && totalVotes === proposal.participants.length)
            ? winner
            : null;
          break;
        case 'supermajority':
          consensus = agreement >= supermajorityRatio ? winner : null;
          break;
        case 'majority':
          consensus = agreement > 0.5 ? winner : null;
          break;
        case 'plurality':
          consensus = winner; // Plurality always has a winner if there are votes
          break;
      }
    }

    return {
      consensus,
      agreement,
      totalVotes,
      breakdown,
      status: proposal.status,
    };
  }

  /**
   * Check if consensus has been reached and optionally complete the vote
   */
  async checkAndComplete(
    voteId: string,
    options: ConsensusOptions = {}
  ): Promise<{ hasConsensus: boolean; result: GetConsensusResult }> {
    const result = await this.getConsensus(voteId, options);
    const proposal = await this.storage.getVote(voteId);

    if (!proposal) {
      return { hasConsensus: false, result };
    }

    const hasConsensus = result.consensus !== null;

    // Complete vote if consensus reached or all participants have voted
    const allVoted = result.totalVotes >= proposal.participants.length;
    if (hasConsensus || allVoted) {
      await this.storage.completeVote(voteId);
    }

    return { hasConsensus, result };
  }

  /**
   * Complete a vote (mark as finished)
   */
  async completeVote(voteId: string): Promise<void> {
    await this.storage.completeVote(voteId);
  }

  /**
   * Get all active votes
   */
  async getActiveVotes(): Promise<VoteProposal[]> {
    const allVotes = await this.storage.getAllVotes();
    return allVotes.filter(v => v.status === 'active');
  }

  /**
   * Get votes created by a specific agent
   */
  async getVotesByCreator(creatorId: string): Promise<VoteProposal[]> {
    const allVotes = await this.storage.getAllVotes();
    return allVotes.filter(v => v.createdBy === creatorId);
  }

  /**
   * Get votes where an agent is a participant
   */
  async getVotesByParticipant(agentId: string): Promise<VoteProposal[]> {
    const allVotes = await this.storage.getAllVotes();
    return allVotes.filter(v => v.participants.includes(agentId));
  }

  /**
   * Calculate the Schulze method (Condorcet winner)
   * This is a more sophisticated voting method that finds the option
   * that would win in a head-to-head against all other options
   */
  async calculateSchulzeWinner(voteId: string): Promise<string | null> {
    const proposal = await this.storage.getVote(voteId);
    if (!proposal) return null;

    const preferences: Map<string, Map<string, number>> = new Map();

    // Initialize preference matrix
    for (const option of proposal.options) {
      preferences.set(option, new Map());
    }

    // Count pairwise preferences
    // For simplicity, we treat each vote as a single choice
    // A full implementation would handle ranked choices
    for (const choice of proposal.votes.values()) {
      for (const option of proposal.options) {
        if (choice === option) {
          const prefMap = preferences.get(option)!;
          for (const other of proposal.options) {
            if (other !== option) {
              prefMap.set(other, (prefMap.get(other) || 0) + 1);
            }
          }
        }
      }
    }

    // Find strongest paths (simplified Schulze)
    // In a full implementation, this would use the Floyd-Warshall algorithm
    const wins = new Map<string, number>();
    for (const option of proposal.options) {
      let totalWins = 0;
      const prefMap = preferences.get(option)!;
      for (const [other, count] of prefMap.entries()) {
        totalWins += count;
      }
      wins.set(option, totalWins);
    }

    // Return option with most wins
    let maxWins = 0;
    let winner: string | null = null;
    for (const [option, total] of wins.entries()) {
      if (total > maxWins) {
        maxWins = total;
        winner = option;
      }
    }

    return winner;
  }

  /**
   * Get voting statistics
   */
  async getStats(): Promise<{
    total: number;
    active: number;
    completed: number;
    cancelled: number;
    averageParticipation: number;
  }> {
    const allVotes = await this.storage.getAllVotes();

    let totalParticipation = 0;

    for (const vote of allVotes) {
      totalParticipation += vote.votes.size;
    }

    return {
      total: allVotes.length,
      active: allVotes.filter(v => v.status === 'active').length,
      completed: allVotes.filter(v => v.status === 'completed').length,
      cancelled: allVotes.filter(v => v.status === 'cancelled').length,
      averageParticipation: allVotes.length > 0
        ? totalParticipation / allVotes.length
        : 0,
    };
  }

  /**
   * Cancel a vote proposal
   */
  async cancelVote(voteId: string): Promise<boolean> {
    const proposal = await this.storage.getVote(voteId);
    if (!proposal || proposal.status !== 'active') {
      return false;
    }

    proposal.status = 'cancelled';
    await this.storage.createVote(proposal);
    return true;
  }
}
