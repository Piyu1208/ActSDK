import type { ActAgent, ActAgentOptions, ActMessage, Interceptor } from './agent.js';
import type { SessionStore } from './stores/store.js';
export declare class OrchBuilder {
    agentList: ActAgent[];
    store?: SessionStore;
    options: ActAgentOptions;
    constructor();
    build(): Orchestrator;
    handoff(agents: ActAgent[]): this;
    withStore(store: SessionStore): this;
    withOptions(options: ActAgentOptions): this;
}
export declare class Orchestrator {
    private instructions;
    private messageHistory;
    private agentMap;
    private openai;
    private model;
    private maxLoops;
    private store?;
    private interceptors;
    constructor(builder: OrchBuilder);
    attachInterceptor(interceptor: Interceptor): void;
    notifyInterceptor(message: ActMessage): void;
    /** Strips ```json ... ``` fences the model sometimes wraps around its JSON. */
    private stripFences;
    /**
     * Parses and validates one orchestrator response.
     * Throws an Error with a model-friendly message if it is invalid.
     */
    private parseStep;
    /** Safely pulls the `text` field out of a sub-agent response, falling back to the raw content. */
    private extractAgentText;
    run(query: string, userId?: string, sessionId?: string): Promise<ActMessage | undefined>;
    consoleRun(query: string, chatHistory?: ActMessage[]): Promise<ActMessage | undefined>;
    chat(): Promise<ActMessage[]>;
}
