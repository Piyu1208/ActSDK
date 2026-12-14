import 'dotenv/config';
import type { ActAgent, ActMessage, Interceptor } from './agent.ts';
import type { SessionStore } from './store.js';
export declare class OrchBuilder {
    instructions: string | undefined;
    agentList: ActAgent[];
    store?: SessionStore;
    constructor();
    build(): Orchestrator;
    handoff(agents: ActAgent[]): this;
    withStore(store: SessionStore): this;
}
export declare class Orchestrator {
    private instructions;
    private messageHistory;
    private agentMap;
    private openai;
    private store?;
    private MAX_LOOPS;
    private interceptors;
    constructor(builder: OrchBuilder);
    builder(): OrchBuilder;
    attachInterceptor(interceptor: Interceptor): void;
    notifyInterceptor(message: ActMessage): void;
    run(query: string, userId?: string, sessionId?: string): Promise<ActMessage | undefined>;
    consoleRun(query: string, chatHistory?: ActMessage[]): Promise<ActMessage | undefined>;
    chat(): Promise<ActMessage[]>;
}
//# sourceMappingURL=orchestrator.d.ts.map