import { Pool } from 'pg';
import type { ActMessage } from '../agent.js';
import type { SessionStore } from './store.js';


export class PostgresStore implements SessionStore {
    private pool: Pool;
    private ready: Promise<void> | undefined;
    private table: string;

    constructor(connectionString: string, tableName = 'agent_messages') {
        // Table name is interpolated into SQL, so restrict it to safe characters
        if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(tableName)) {
            throw new Error('Invalid table name');
        }
        this.table = tableName;
        this.pool = new Pool({ connectionString });
    }

    // Runs once; creates the table and index if they don't exist
    private ensureReady() {
        this.ready ??= (async () => {
            await this.pool.query(`
                CREATE TABLE IF NOT EXISTS ${this.table} (
                    id bigserial PRIMARY KEY,
                    user_id text NOT NULL,
                    session_id text NOT NULL,
                    role text NOT NULL,
                    content text NOT NULL,
                    created_at timestamptz NOT NULL DEFAULT now()
                )
            `);
            await this.pool.query(`
                CREATE INDEX IF NOT EXISTS ${this.table}_session_idx
                ON ${this.table} (user_id, session_id, id)
            `);
        })().catch(err => {
            this.ready = undefined; // allow retry on next call
            throw err;
        });
        return this.ready;
    }

    async load(userId: string, id: string) {
        await this.ensureReady();
        const { rows } = await this.pool.query(
            `SELECT role, content FROM ${this.table} WHERE user_id = $1 AND session_id = $2 ORDER BY id`,
            [userId, id]
        );
        return rows as ActMessage[];
    }

    async append(userId: string, id: string, msgs: ActMessage[]) {
        if (msgs.length === 0) return;
        await this.ensureReady();
        const values = msgs.flatMap(m => [userId, id, m.role, m.content]);
        const placeholders = msgs
            .map((_, i) => `($${i * 4 + 1}, $${i * 4 + 2}, $${i * 4 + 3}, $${i * 4 + 4})`)
            .join(',');
        await this.pool.query(
            `INSERT INTO ${this.table} (user_id, session_id, role, content) VALUES ${placeholders}`,
            values
        );
    }

    async close() {
        await this.pool.end();
    }
}