/**
 * Shared State Service
 * Handles shared state management with version control and watchers
 */

import type { ICoordinationStorage } from '../storage/index.js';
import type {
  StateEntry,
  StateGetOptions,
  StateSetOptions,
  StateWatchOptions,
  StateGetResult,
  StateSetResult,
  StateWatchResult,
  StateWatchCallback,
} from '../types.js';

/**
 * State watch subscription
 */
interface WatchSubscription {
  key: string;
  agentId: string;
  callback: StateWatchCallback;
}

/**
 * Shared State Service
 */
export class StateService {
  private storage: ICoordinationStorage;
  private watchSubscriptions: Map<string, WatchSubscription[]>;
  private watchCallbacks: Map<string, StateWatchCallback[]>;

  constructor(storage: ICoordinationStorage) {
    this.storage = storage;
    this.watchSubscriptions = new Map();
    this.watchCallbacks = new Map();
  }

  /**
   * Get a state value
   */
  async get(options: StateGetOptions): Promise<StateGetResult> {
    let entry: StateEntry | null;

    if (options.version !== undefined) {
      entry = await this.storage.getStateVersion(options.key, options.version);
    } else {
      entry = await this.storage.getState(options.key);
    }

    if (!entry) {
      return {
        value: null,
        version: 0,
        exists: false,
      };
    }

    return {
      value: entry.value,
      version: entry.version,
      exists: true,
    };
  }

  /**
   * Set a state value
   */
  async set(options: StateSetOptions): Promise<StateSetResult> {
    const existing = await this.storage.getState(options.key);

    // Check version if required
    if (options.requireVersion !== undefined) {
      if (!existing || existing.version !== options.requireVersion) {
        throw new Error(
          `Version mismatch for key '${options.key}': expected ${options.requireVersion}, got ${existing?.version || 0}`
        );
      }
    }

    // Update or create state
    const entry = await this.storage.updateState(
      options.key,
      options.value,
      options.createdBy
    );

    if (!entry) {
      return {
        set: false,
        version: 0,
        created: false,
      };
    }

    // Notify watchers
    await this.notifyWatchers(options.key, entry.value, entry.version);

    return {
      set: true,
      version: entry.version,
      created: !existing,
    };
  }

  /**
   * Delete a state value
   */
  async delete(key: string): Promise<boolean> {
    return await this.storage.deleteState(key);
  }

  /**
   * Watch a state key for changes
   */
  async watch(options: StateWatchOptions, callback: StateWatchCallback): Promise<StateWatchResult> {
    // Add to storage
    await this.storage.addStateWatcher(options.key, options.agentId);

    // Register local callback
    if (!this.watchCallbacks.has(options.key)) {
      this.watchCallbacks.set(options.key, []);
    }
    this.watchCallbacks.get(options.key)!.push(callback);

    // Track subscription
    if (!this.watchSubscriptions.has(options.agentId)) {
      this.watchSubscriptions.set(options.agentId, []);
    }
    this.watchSubscriptions.get(options.agentId)!.push({
      key: options.key,
      agentId: options.agentId,
      callback,
    });

    return {
      watching: true,
      key: options.key,
    };
  }

  /**
   * Unwatch a state key
   */
  async unwatch(key: string, agentId: string): Promise<boolean> {
    // Remove from storage
    await this.storage.removeStateWatcher(key, agentId);

    // Remove local callbacks
    const callbacks = this.watchCallbacks.get(key);
    if (callbacks) {
      // Remove all callbacks for this agent on this key
      const subscriptions = this.watchSubscriptions.get(agentId);
      if (subscriptions) {
        const toRemove = subscriptions.filter(s => s.key === key);
        for (const sub of toRemove) {
          const idx = callbacks.indexOf(sub.callback);
          if (idx >= 0) {
            callbacks.splice(idx, 1);
          }
        }
        // Remove from subscriptions list
        this.watchSubscriptions.set(
          agentId,
          subscriptions.filter(s => s.key !== key)
        );
      }

      // Clean up empty callback arrays
      if (callbacks.length === 0) {
        this.watchCallbacks.delete(key);
      }
    }

    return true;
  }

  /**
   * Unwatch all keys for an agent
   */
  async unwatchAll(agentId: string): Promise<number> {
    const subscriptions = this.watchSubscriptions.get(agentId);
    if (!subscriptions) return 0;

    let count = 0;
    for (const sub of subscriptions) {
      await this.storage.removeStateWatcher(sub.key, agentId);

      const callbacks = this.watchCallbacks.get(sub.key);
      if (callbacks) {
        const idx = callbacks.indexOf(sub.callback);
        if (idx >= 0) {
          callbacks.splice(idx, 1);
        }
        if (callbacks.length === 0) {
          this.watchCallbacks.delete(sub.key);
        }
      }
      count++;
    }

    this.watchSubscriptions.delete(agentId);
    return count;
  }

  /**
   * Notify watchers of a state change
   */
  private async notifyWatchers(key: string, value: unknown, version: number): Promise<void> {
    const callbacks = this.watchCallbacks.get(key);
    if (!callbacks) return;

    for (const callback of callbacks) {
      try {
        await callback(key, value, version);
      } catch (error) {
        console.error(`Error notifying watcher for key '${key}':`, error);
      }
    }
  }

  /**
   * Get all state keys
   */
  async getKeys(): Promise<string[]> {
    return await this.storage.getAllStateKeys();
  }

  /**
   * Get state entry with full metadata
   */
  async getEntry(key: string): Promise<StateEntry | null> {
    return await this.storage.getState(key);
  }

  /**
   * Get multiple state values
   */
  async getMultiple(keys: string[]): Promise<Map<string, StateGetResult>> {
    const results = new Map<string, StateGetResult>();

    for (const key of keys) {
      results.set(key, await this.get({ key }));
    }

    return results;
  }

  /**
   * Set multiple state values
   */
  async setMultiple(
    entries: Array<{ key: string; value: unknown; createdBy: string }>,
    options?: { atomic?: boolean }
  ): Promise<Map<string, StateSetResult>> {
    const results = new Map<string, StateSetResult>();

    if (options?.atomic) {
      // For atomic operations, we would need transactions
      // This is a simplified implementation
      for (const entry of entries) {
        const result = await this.set({
          key: entry.key,
          value: entry.value,
          createdBy: entry.createdBy,
        });
        results.set(entry.key, result);
      }
    } else {
      for (const entry of entries) {
        const result = await this.set({
          key: entry.key,
          value: entry.value,
          createdBy: entry.createdBy,
        });
        results.set(entry.key, result);
      }
    }

    return results;
  }

  /**
   * Get watchers for a key
   */
  async getWatchers(key: string): Promise<string[]> {
    return await this.storage.getStateWatchers(key);
  }

  /**
   * Get state statistics
   */
  async getStats(): Promise<{
    totalKeys: number;
    totalWatchers: number;
    topWatched: Array<{ key: string; watchers: number }>;
  }> {
    const keys = await this.storage.getAllStateKeys();

    let totalWatchers = 0;
    const keyWatcherCounts: Array<{ key: string; watchers: number }> = [];

    for (const key of keys) {
      const watchers = await this.storage.getStateWatchers(key);
      totalWatchers += watchers.length;
      keyWatcherCounts.push({ key, watchers: watchers.length });
    }

    // Sort by watcher count
    keyWatcherCounts.sort((a, b) => b.watchers - a.watchers);

    return {
      totalKeys: keys.length,
      totalWatchers,
      topWatched: keyWatcherCounts.slice(0, 10),
    };
  }

  /**
   * Compare and set (CAS) operation
   * Sets value only if it matches the expected value
   */
  async compareAndSet(
    key: string,
    expected: unknown,
    newValue: unknown,
    createdBy: string
  ): Promise<{ success: boolean; version?: number }> {
    const current = await this.storage.getState(key);

    if (!current) {
      return { success: false };
    }

    // Simple value comparison
    const matches = JSON.stringify(current.value) === JSON.stringify(expected);

    if (matches) {
      const result = await this.set({
        key,
        value: newValue,
        createdBy,
      });
      return { success: result.set, version: result.version };
    }

    return { success: false };
  }

  /**
   * Get or create a state value
   * Creates with default value if doesn't exist
   */
  async getOrCreate(
    key: string,
    defaultValue: unknown,
    createdBy: string
  ): Promise<{ value: unknown; version: number; created: boolean }> {
    const existing = await this.storage.getState(key);

    if (existing) {
      return {
        value: existing.value,
        version: existing.version,
        created: false,
      };
    }

    const result = await this.set({
      key,
      value: defaultValue,
      createdBy,
    });

    return {
      value: defaultValue,
      version: result.version,
      created: result.created,
    };
  }
}
