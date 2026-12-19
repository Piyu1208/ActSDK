import { ORCHESTRATOR_PROMPT } from './config.js';
import OpenAI from 'openai';
import type { ActAgent, ActAgentOptions, ActMessage, Interceptor } from './agent.js';

import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import type { SessionStore } from './stores/store.js';

type OrchStep =
    | { step: 'think' | 'plan' | 'analyse'; text: string }
    | { step: 'output'; text: string }
    | { step: 'handoff'; agentName: string; input: string };

const INTERMEDIATE_STEPS = ['think', 'plan', 'analyse'] as const;

const DEFAULT_MODEL = 'gpt-4o-mini';
const DEFAULT_MAX_LOOPS = 20;

export class OrchBuilder {
    public agentList: ActAgent[];
    public store?: SessionStore;
    public options: ActAgentOptions;

    constructor() {
        this.agentList = [];
        this.options = {};
    }

    public build() {
        return new Orchestrator(this);
    }

    public handoff(agents: ActAgent[]) {
        this.agentList.push(...agents);
        return this;
    }

    public withStore(store: SessionStore) {
        this.store = store;
        return this;
    }

    public withOptions(options: ActAgentOptions) {
        this.options = { ...this.options, ...options };
        return this;
    }
}

export class Orchestrator {
    private instructions: string;
    private messageHistory: ActMessage[];
    private agentMap: Map<string, ActAgent>;
    private openai: OpenAI;
    private model: string;
    private maxLoops: number;

    private store?: SessionStore | undefined;

    private interceptors: Interceptor[];

    constructor(builder: OrchBuilder) {
        this.agentMap = new Map();

        const apiKey = builder.options.apiKey ?? process.env.OPENAI_API_KEY;
        if (!apiKey) {
            throw new Error(
                'actionsdk: no API key found. Pass one with .withOptions({ apiKey }) or set OPENAI_API_KEY.'
            );
        }
        const baseURL = builder.options.baseURL ?? process.env.OPENAI_BASE_URL;

        this.openai = new OpenAI({ apiKey, ...(baseURL ? { baseURL } : {}) });
        this.model = builder.options.model ?? DEFAULT_MODEL;
        this.maxLoops = builder.options.maxLoops ?? DEFAULT_MAX_LOOPS;

        for (const a of builder.agentList) {
            this.agentMap.set(a.name, a);
        }

        this.instructions = `
        ${ORCHESTRATOR_PROMPT}\n\n

        Available Agents:
        ${builder.agentList.map(a => JSON.stringify({
            agentName: a.name
        })).join('\n')}
        `;

        this.messageHistory = [];
        this.interceptors = [];
        this.store = builder.store;
    }

    public attachInterceptor(interceptor: Interceptor) {
        this.interceptors.push(interceptor);
    }

    public notifyInterceptor(message: ActMessage) {
        for (const interceptor of this.interceptors) {
            interceptor(message);
        }
    }

    /** Strips ```json ... ``` fences the model sometimes wraps around its JSON. */
    private stripFences(raw: string): string {
        return raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
    }

    /**
     * Parses and validates one orchestrator response.
     * Throws an Error with a model-friendly message if it is invalid.
     */
    private parseStep(text: string): OrchStep {
        let data: any;
        try {
            data = JSON.parse(text);
        } catch {
            throw new Error('Response was not valid JSON.');
        }

        if (!data || typeof data !== 'object' || typeof data.step !== 'string') {
            throw new Error('Response must be a JSON object with a string "step" field.');
        }

        // Accept the American spelling too
        const step = data.step.toLowerCase() === 'analyze' ? 'analyse' : data.step.toLowerCase();

        if ((INTERMEDIATE_STEPS as readonly string[]).includes(step)) {
            if (typeof data.text !== 'string') {
                throw new Error(`A ${data.step} step requires a string "text" field.`);
            }
            return { step: step as 'think' | 'plan' | 'analyse', text: data.text };
        }

        if (step === 'output') {
            if (typeof data.text !== 'string' || !data.text.trim()) {
                throw new Error('An OUTPUT step requires a non-empty string "text" field.');
            }
            return { step: 'output', text: data.text };
        }

        if (step === 'handoff') {
            if (typeof data.agentName !== 'string' || !data.agentName) {
                throw new Error('A handoff requires a string "agentName" field.');
            }
            if (data.input === undefined || data.input === null) {
                throw new Error('A handoff requires an "input" field.');
            }
            return {
                step: 'handoff',
                agentName: data.agentName,
                input: typeof data.input === 'string' ? data.input : JSON.stringify(data.input)
            };
        }

        throw new Error(`Unknown step "${data.step}". Use THINK, PLAN, ANALYSE, HANDOFF or OUTPUT.`);
    }

    /** Safely pulls the `text` field out of a sub-agent response, falling back to the raw content. */
    private extractAgentText(content: string): string {
        try {
            const parsed = JSON.parse(content);
            return typeof parsed?.text === 'string' ? parsed.text : content;
        } catch {
            return content;
        }
    }

    public async run(query: string, userId?: string, sessionId?: string): Promise<ActMessage | undefined> {
        if (sessionId && this.store && !userId) {
            throw new Error('userId is required when using a session store');
        }

        // Seed the working history from the DB (user inputs + final outputs)
        if (sessionId && userId && this.store) {
            this.messageHistory = await this.store.load(userId, sessionId);
        }

        // append user query to history
        const userMsg: ActMessage = {
            role: 'user',
            content: query
        };
        this.messageHistory.push(userMsg);

        for (let i = 0; i < this.maxLoops; i++) {
            const response = await this.openai.responses.create({
                model: this.model,
                input: [
                    { role: 'system', content: this.instructions },
                    ...this.messageHistory.map(e => ({ role: e.role, content: e.content }))
                ]
            });

            const assistantMsg: ActMessage = {
                role: 'assistant',
                content: this.stripFences(response.output_text)
            };
            this.messageHistory.push(assistantMsg);
            this.notifyInterceptor(assistantMsg);

            let parsedResponse: OrchStep;
            try {
                parsedResponse = this.parseStep(assistantMsg.content);
            } catch (err) {
                // Feed the error back so the model can correct itself on the next loop
                const errorMsg: ActMessage = {
                    role: 'developer',
                    content: `Invalid response: ${err instanceof Error ? err.message : err} Reply with valid JSON only.`
                };
                this.messageHistory.push(errorMsg);
                this.notifyInterceptor(errorMsg);
                continue;
            }

            if (parsedResponse.step === 'output') {
                if (sessionId && userId && this.store) {
                    await this.store.append(userId, sessionId, [userMsg, assistantMsg]);
                }
                return assistantMsg;
            }

            // THINK / PLAN / ANALYSE are intermediate steps: nothing to execute, let the model continue
            if (parsedResponse.step !== 'handoff') {
                continue;
            }

            // step === 'handoff'
            const { agentName, input: agentInput } = parsedResponse;
            const agent = this.agentMap.get(agentName);

            if (!agent) {
                const errorMsg: ActMessage = {
                    role: 'developer',
                    content: `Error: agent with name ${agentName} does not exist.`
                };
                this.messageHistory.push(errorMsg);
                this.notifyInterceptor(errorMsg);
                continue;
            }

            const agentRes = await agent.run(agentInput);

            // agent.run() returns undefined when the sub-agent hits its loop limit
            if (!agentRes) {
                const errorMsg: ActMessage = {
                    role: 'developer',
                    content: `Error: agent ${agentName} did not produce a final output (loop limit reached).`
                };
                this.messageHistory.push(errorMsg);
                this.notifyInterceptor(errorMsg);
                continue;
            }

            this.messageHistory.push({
                role: 'developer',
                content: JSON.stringify({
                    agentName,
                    input: agentInput,
                    agentRes: agentRes.content
                })
            });

            this.notifyInterceptor({
                role: 'developer',
                content: JSON.stringify({
                    agentName,
                    input: agentInput,
                    agentRes: this.extractAgentText(agentRes.content)
                })
            });
        }

        return undefined;
    }

    public async consoleRun(query: string, chatHistory: ActMessage[] = []): Promise<ActMessage | undefined> {
        // Working history for this run only. Handoffs and intermediate steps stay here.
        const messages: ActMessage[] = [
            ...chatHistory,
            { role: 'user', content: query }
        ];

        for (let i = 0; i < this.maxLoops; i++) {
            const response = await this.openai.responses.create({
                model: this.model,
                input: [
                    { role: 'system', content: this.instructions },
                    ...messages.map(e => ({ role: e.role, content: e.content }))
                ]
            });

            const assistantMsg: ActMessage = {
                role: 'assistant',
                content: this.stripFences(response.output_text)
            };
            messages.push(assistantMsg);
            this.notifyInterceptor(assistantMsg);

            let parsedResponse: OrchStep;
            try {
                parsedResponse = this.parseStep(assistantMsg.content);
            } catch (err) {
                // Feed the error back so the model can correct itself on the next loop
                const errorMsg: ActMessage = {
                    role: 'developer',
                    content: `Invalid response: ${err instanceof Error ? err.message : err} Reply with valid JSON only.`
                };
                messages.push(errorMsg);
                this.notifyInterceptor(errorMsg);
                continue;
            }

            if (parsedResponse.step === 'output') {
                return assistantMsg;
            }

            // THINK / PLAN / ANALYSE are intermediate steps: nothing to execute, let the model continue
            if (parsedResponse.step !== 'handoff') {
                continue;
            }

            // step === 'handoff'
            const { agentName, input: agentInput } = parsedResponse;
            const agent = this.agentMap.get(agentName);

            if (!agent) {
                const errorMsg: ActMessage = {
                    role: 'developer',
                    content: `Error: agent with name ${agentName} does not exist.`
                };
                messages.push(errorMsg);
                this.notifyInterceptor(errorMsg);
                continue;
            }

            const agentRes = await agent.run(agentInput);

            if (!agentRes) {
                const errorMsg: ActMessage = {
                    role: 'developer',
                    content: `Error: agent ${agentName} did not produce a final output (loop limit reached).`
                };
                messages.push(errorMsg);
                this.notifyInterceptor(errorMsg);
                continue;
            }

            messages.push({
                role: 'developer',
                content: JSON.stringify({
                    agentName,
                    input: agentInput,
                    agentRes: agentRes.content
                })
            });

            this.notifyInterceptor({
                role: 'developer',
                content: JSON.stringify({
                    agentName,
                    input: agentInput,
                    agentRes: this.extractAgentText(agentRes.content)
                })
            });
        }

        return undefined;
    }


    public async chat() {
        // Only user queries and final agent output (raw JSON)
        const chatHistory: ActMessage[] = [];

        const rl = readline.createInterface({ input, output });
        console.log("Chat started. Type 'exit' to quit.\n");

        try {
            while (true) {
                const query = (await rl.question('You: ')).trim();

                if (!query) continue;
                if (query.toLowerCase() === 'exit') break;

                try {
                    // consoleRun() adds the user query itself, so don't push it beforehand
                    const result = await this.consoleRun(query, chatHistory);

                    if (!result) {
                        console.log('Agent: (no final output; max loops reached)\n');
                        continue;
                    }

                    // Display only the text field; fall back to raw content if parsing fails
                    let displayText = result.content;
                    try {
                        const parsed = JSON.parse(result.content);
                        displayText = parsed.text ?? result.content;
                    } catch {
                        // not JSON, use as-is
                    }

                    // Commit the turn only after success, storing the raw JSON
                    chatHistory.push({ role: 'user', content: query });
                    chatHistory.push({ role: 'assistant', content: result.content });

                    console.log(`Agent: ${displayText}\n`);
                } catch (err) {
                    console.error('Error:', err instanceof Error ? err.message : err);
                }
            }
        } finally {
            rl.close();
        }

        return chatHistory;
    }
}