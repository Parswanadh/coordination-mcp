/**
 * Consensus and Voting Tests
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { InMemoryStorage } from '../src/storage/index.js';
import { ConsensusService } from '../src/consensus/voting.js';

describe('Consensus Service', () => {
  let storage: InMemoryStorage;
  let consensusService: ConsensusService;

  beforeEach(async () => {
    storage = new InMemoryStorage();
    await storage.initialize();
    consensusService = new ConsensusService(storage);
  });

  describe('propose', () => {
    it('should create a new voting proposal', async () => {
      const result = await consensusService.propose({
        proposal: 'Choose a color scheme',
        options: ['Blue', 'Red', 'Green'],
        participants: ['agent-1', 'agent-2', 'agent-3'],
        createdBy: 'agent-1',
      });

      expect(result.voteId).toBeTruthy();
    });

    it('should require at least 2 options', async () => {
      await expect(
        consensusService.propose({
          proposal: 'Invalid proposal',
          options: ['Only one'],
          participants: ['agent-1'],
          createdBy: 'agent-1',
        })
      ).rejects.toThrow();
    });
  });

  describe('castVote', () => {
    let voteId: string;

    beforeEach(async () => {
      const result = await consensusService.propose({
        proposal: 'Choose a color',
        options: ['Blue', 'Red'],
        participants: ['agent-1', 'agent-2', 'agent-3'],
        createdBy: 'agent-1',
      });
      voteId = result.voteId;
    });

    it('should record a vote', async () => {
      const result = await consensusService.castVote({
        voteId,
        agentId: 'agent-1',
        choice: 'Blue',
      });

      expect(result.recorded).toBe(true);
      expect(result.choice).toBe('Blue');
    });

    it('should reject vote from non-participant', async () => {
      await expect(
        consensusService.castVote({
          voteId,
          agentId: 'agent-999',
          choice: 'Blue',
        })
      ).rejects.toThrow();
    });

    it('should reject invalid choice', async () => {
      await expect(
        consensusService.castVote({
          voteId,
          agentId: 'agent-1',
          choice: 'Yellow',
        })
      ).rejects.toThrow();
    });
  });

  describe('getConsensus', () => {
    let voteId: string;

    beforeEach(async () => {
      const result = await consensusService.propose({
        proposal: 'Choose a color',
        options: ['Blue', 'Red', 'Green'],
        participants: ['agent-1', 'agent-2', 'agent-3'],
        createdBy: 'agent-1',
      });
      voteId = result.voteId;
    });

    it('should calculate majority consensus', async () => {
      await consensusService.castVote({ voteId, agentId: 'agent-1', choice: 'Blue' });
      await consensusService.castVote({ voteId, agentId: 'agent-2', choice: 'Blue' });
      await consensusService.castVote({ voteId, agentId: 'agent-3', choice: 'Red' });

      const result = await consensusService.getConsensus(voteId, {
        threshold: 'majority',
      });

      expect(result.consensus).toBe('Blue');
      expect(result.agreement).toBeCloseTo(0.67, 2);
      expect(result.totalVotes).toBe(3);
    });

    it('should calculate unanimous consensus', async () => {
      await consensusService.castVote({ voteId, agentId: 'agent-1', choice: 'Blue' });
      await consensusService.castVote({ voteId, agentId: 'agent-2', choice: 'Blue' });
      await consensusService.castVote({ voteId, agentId: 'agent-3', choice: 'Blue' });

      const result = await consensusService.getConsensus(voteId, {
        threshold: 'unanimous',
      });

      expect(result.consensus).toBe('Blue');
      expect(result.agreement).toBe(1);
    });

    it('should return no consensus without majority', async () => {
      await consensusService.castVote({ voteId, agentId: 'agent-1', choice: 'Blue' });
      await consensusService.castVote({ voteId, agentId: 'agent-2', choice: 'Red' });
      await consensusService.castVote({ voteId, agentId: 'agent-3', choice: 'Green' });

      const result = await consensusService.getConsensus(voteId, {
        threshold: 'majority',
      });

      expect(result.consensus).toBeNull();
    });

    it('should provide vote breakdown', async () => {
      await consensusService.castVote({ voteId, agentId: 'agent-1', choice: 'Blue' });
      await consensusService.castVote({ voteId, agentId: 'agent-2', choice: 'Blue' });
      await consensusService.castVote({ voteId, agentId: 'agent-3', choice: 'Red' });

      const result = await consensusService.getConsensus(voteId);

      expect(result.breakdown).toEqual({
        Blue: 2,
        Red: 1,
      });
    });
  });

  describe('completeVote', () => {
    it('should mark vote as completed', async () => {
      const result = await consensusService.propose({
        proposal: 'Choose a color',
        options: ['Blue', 'Red'],
        participants: ['agent-1', 'agent-2'],
        createdBy: 'agent-1',
      });

      await consensusService.completeVote(result.voteId);

      const vote = await consensusService.getVote(result.voteId);
      expect(vote?.status).toBe('completed');
    });
  });

  describe('getVotesByCreator', () => {
    it('should return votes created by an agent', async () => {
      await consensusService.propose({
        proposal: 'Vote 1',
        options: ['A', 'B'],
        participants: ['agent-2'],
        createdBy: 'agent-1',
      });
      await consensusService.propose({
        proposal: 'Vote 2',
        options: ['A', 'B'],
        participants: ['agent-1'],
        createdBy: 'agent-1',
      });
      await consensusService.propose({
        proposal: 'Vote 3',
        options: ['A', 'B'],
        participants: ['agent-1'],
        createdBy: 'agent-2',
      });

      const votes = await consensusService.getVotesByCreator('agent-1');

      expect(votes).toHaveLength(2);
      expect(votes.every(v => v.createdBy === 'agent-1')).toBe(true);
    });
  });
});
