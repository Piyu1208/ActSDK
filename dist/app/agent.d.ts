export interface ActTool {
    name: string;
    description: string;
    doc?: string;
    executor: (input: string) => Promise<string>;
}
export interface ActMessage {
    role: 'user' | 'assistant' | 'developer' | 'system';
    content: string;
}
export type Interceptor = (message: ActMessage) => void;
export interface ActAgentOptions {
    /** Falls back to the OPENAI_API_KEY environment variable. */
    apiKey?: string | undefined;
    /** Falls back to OPENAI_BASE_URL, then the OpenAI default endpoint. */
    baseURL?: string | undefined;
    /** Defaults to 'gpt-4o-mini'. */
    model?: string | undefined;
    /** Maximum LLM calls per run(). Defaults to 20. */
    maxLoops?: number | undefined;
}
export declare class ActBuilder {
    instructions: string | undefined;
    toolList: ActTool[];
    agentList: ActAgent[];
    options: ActAgentOptions;
    constructor();
    tool(newTools: ActTool[]): this;
    handoff(agents: ActAgent[]): this;
    withOptions(options: ActAgentOptions): this;
    build(name: string): ActAgent;
    setInstructions(instructions: string): this;
}
export declare class ActAgent {
    name: string;
    private instructions;
    private messageHistory;
    private toolMap;
    private agentMap;
    private openai;
    private model;
    private maxLoops;
    private interceptors;
    constructor(builder: ActBuilder, name: string);
    showInstructions(): void;
    attachInterceptor(interceptor: Interceptor): void;
    notifyInterceptor(message: ActMessage): void;
    /** Strips ```json ... ``` fences the model sometimes wraps around its JSON. */
    private stripFences;
    /**
     * Parses and validates one agent response.
     * Throws an Error with a model-friendly message if it is invalid.
     */
    private parseStep;
    run(query: string): Promise<ActMessage | undefined>;
}
