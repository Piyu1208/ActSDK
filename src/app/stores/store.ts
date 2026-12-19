import type { ActMessage } from '../agent.js';



export interface SessionStore {
    load(userId: string, sessionId: string): Promise<ActMessage[]>;
    append(userId: string, sessionId: string, msgs: ActMessage[]): Promise<void>;
}



