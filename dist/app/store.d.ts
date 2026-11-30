import type { ActMessage } from './agent.ts';
import type { Db } from 'mongodb';
export interface SessionStore {
    load(sessionId: string): Promise<ActMessage[]>;
    append(sessionId: string, msgs: ActMessage[]): Promise<void>;
}
export declare class MongoStore implements SessionStore {
    private col;
    private ready?;
    constructor(db: Db, collectionName?: string);
    private ensureReady;
    load(id: string): Promise<ActMessage[]>;
    append(id: string, msgs: ActMessage[]): Promise<void>;
}
export declare class PostgresStore implements SessionStore {
    private pool;
    private ready;
    private table;
    constructor(connectionString: string, tableName?: string);
    private ensureReady;
    load(id: string): Promise<ActMessage[]>;
    append(id: string, msgs: ActMessage[]): Promise<void>;
    close(): Promise<void>;
}
//# sourceMappingURL=store.d.ts.map