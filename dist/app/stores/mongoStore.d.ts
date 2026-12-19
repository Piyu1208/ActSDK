import type { Db } from 'mongodb';
import type { ActMessage } from '../agent.js';
import type { SessionStore } from './store.js';
export declare class MongoStore implements SessionStore {
    private col;
    private ready?;
    constructor(db: Db, collectionName?: string);
    private ensureReady;
    load(userId: string, id: string): Promise<ActMessage[]>;
    append(userId: string, id: string, msgs: ActMessage[]): Promise<void>;
}
