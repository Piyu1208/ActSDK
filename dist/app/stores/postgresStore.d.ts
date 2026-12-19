import type { ActMessage } from '../agent.js';
import type { SessionStore } from './store.js';
export declare class PostgresStore implements SessionStore {
    private pool;
    private ready;
    private table;
    constructor(connectionString: string, tableName?: string);
    private ensureReady;
    load(userId: string, id: string): Promise<ActMessage[]>;
    append(userId: string, id: string, msgs: ActMessage[]): Promise<void>;
    close(): Promise<void>;
}
