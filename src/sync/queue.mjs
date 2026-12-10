export class SyncQueue {
  constructor(storage = globalThis.localStorage) { this.storage = storage; this.key = 'pompe-terre-sync-queue-v1'; }
  read() { try { return JSON.parse(this.storage?.getItem(this.key) || '[]'); } catch { return []; } }
  enqueue(operation) {
    const queue = this.read();
    const item = { idempotencyKey: operation.idempotencyKey || crypto.randomUUID(), createdAt: new Date().toISOString(), attempts: 0, status: 'pending', ...operation };
    if (!queue.some(entry => entry.idempotencyKey === item.idempotencyKey)) queue.push(item);
    this.storage?.setItem(this.key, JSON.stringify(queue));
    return item;
  }
  pending() { return this.read().filter(item => item.status === 'pending' || item.status === 'retry'); }
  mark(idempotencyKey, status, error = '') {
    const queue = this.read().map(item => item.idempotencyKey === idempotencyKey ? { ...item, status, error, attempts: item.attempts + 1, updatedAt: new Date().toISOString() } : item);
    this.storage?.setItem(this.key, JSON.stringify(queue));
  }
}
