import { Pool } from 'pg';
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
export class PostgresStore {
    pool;
    ready;
    table;
    constructor(connectionString, tableName = 'agent_messages') {
        // Table name is interpolated into SQL, so restrict it to safe characters
        if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(tableName)) {
            throw new Error('Invalid table name');
        }
        this.table = tableName;
        this.pool = new Pool({ connectionString });
    }
    // Runs once; creates the table and index if they don't exist
    ensureReady() {
        this.ready ??= (async () => {
            await this.pool.query(`
                CREATE TABLE IF NOT EXISTS ${this.table} (
                    id bigserial PRIMARY KEY,
                    session_id text NOT NULL,
                    role text NOT NULL,
                    content text NOT NULL,
                    created_at timestamptz NOT NULL DEFAULT now()
                )
            `);
            await this.pool.query(`
                CREATE INDEX IF NOT EXISTS ${this.table}_session_idx
                ON ${this.table} (session_id, id)
            `);
        })().catch(err => {
            this.ready = undefined; // allow retry on next call
            throw err;
        });
        return this.ready;
    }
    async load(id) {
        await this.ensureReady();
        const { rows } = await this.pool.query(`SELECT role, content FROM ${this.table} WHERE session_id = $1 ORDER BY id`, [id]);
        return rows;
    }
    async append(id, msgs) {
        if (msgs.length === 0)
            return;
        await this.ensureReady();
        const values = msgs.flatMap(m => [id, m.role, m.content]);
        const placeholders = msgs
            .map((_, i) => `($${i * 3 + 1}, $${i * 3 + 2}, $${i * 3 + 3})`)
            .join(',');
        await this.pool.query(`INSERT INTO ${this.table} (session_id, role, content) VALUES ${placeholders}`, values);
    }
    async close() {
        await this.pool.end();
    }
}
//# sourceMappingURL=store.js.map