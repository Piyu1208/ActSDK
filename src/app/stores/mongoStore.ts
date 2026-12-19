import type { Collection, Db } from 'mongodb';
import type { ActMessage } from '../agent.js';
import type { SessionStore } from './store.js';


export class MongoStore implements SessionStore {
    private col: Collection;
    private ready?: Promise<unknown> | undefined;

    constructor(db: Db, collectionName = 'agent_messages') {
        this.col = db.collection(collectionName);
    }

    // Runs once; createIndex also creates the collection if it doesn't exist
    private ensureReady() {
        this.ready ??= this.col.createIndex({ userId: 1, sessionId: 1, _id: 1 }).catch(err => {
            this.ready = undefined; // allow retry on next call
            throw err;
        });
        return this.ready;
    }

    async load(userId: string, id: string) {
        await this.ensureReady();
        const docs = await this.col.find({ userId, sessionId: id }).sort({ _id: 1 }).toArray();
        return docs.map(d => ({ role: d.role, content: d.content })) as ActMessage[];
    }

    async append(userId: string, id: string, msgs: ActMessage[]) {
        await this.ensureReady();
        await this.col.insertMany(
            msgs.map(m => ({ userId, sessionId: id, role: m.role, content: m.content }))
        );
    }
}