export class MongoStore {
    col;
    ready;
    constructor(db, collectionName = 'agent_messages') {
        this.col = db.collection(collectionName);
    }
    // Runs once; createIndex also creates the collection if it doesn't exist
    ensureReady() {
        this.ready ??= this.col.createIndex({ sessionId: 1, _id: 1 }).catch(err => {
            this.ready = undefined; // allow retry on next call
            throw err;
        });
        return this.ready;
    }
    async load(id) {
        await this.ensureReady();
        const docs = await this.col.find({ sessionId: id }).sort({ _id: 1 }).toArray();
        return docs.map(d => ({ role: d.role, content: d.content }));
    }
    async append(id, msgs) {
        await this.ensureReady();
        await this.col.insertMany(msgs.map(m => ({ sessionId: id, role: m.role, content: m.content })));
    }
}
//# sourceMappingURL=store.js.map