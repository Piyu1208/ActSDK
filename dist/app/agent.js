import { HARNESS_PROMPT } from './config.js';
import OpenAI from "openai";
import "dotenv/config";
const INTERMEDIATE_STEPS = ['initial', 'think', 'analyse'];
function isIntermediateStep(step) {
    return INTERMEDIATE_STEPS.includes(step);
}
export class ActBuilder {
    instructions;
    toolList;
    agentList;
    constructor() {
        this.toolList = [];
        this.agentList = [];
    }
    tool(newTools) {
        this.toolList.push(...newTools);
        return this;
    }
    handoff(agents) {
        this.agentList.push(...agents);
        return this;
    }
    build(name) {
        return new ActAgent(this, name);
    }
    setInstructions(instructions) {
        this.instructions = instructions;
        return this;
    }
}
export class ActAgent {
    name;
    instructions;
    messageHistory;
    toolMap;
    agentMap;
    openai;
    MAX_LOOPS = 20;
    interceptors;
    constructor(builder, name) {
        this.name = name;
        this.toolMap = new Map();
        this.agentMap = new Map();
        this.openai = new OpenAI({
            baseURL: 'https://aicredits.in/v1',
            apiKey: process.env.OPENAI_API_KEY
        });
        for (const t of builder.toolList) {
            this.toolMap.set(t.name, t);
        }
        for (const a of builder.agentList) {
            this.agentMap.set(a.name, a);
        }
        this.instructions = `
        ${HARNESS_PROMPT}\n\n

        System Prompt:
        ${builder.instructions}\n\n

        Available Tools:
        ${builder.toolList.map(t => JSON.stringify({
            functionName: t.name,
            functionDescritption: t.description,
            functionDoc: t.doc
        })).join('\n')}

        Available Agents: 
        ${builder.agentList.map(a => JSON.stringify({
            agentName: a.name
        })).join('\n')}
        `;
        this.messageHistory = [];
        this.interceptors = [];
    }
    builder() {
        return new ActBuilder();
    }
    showInstructions() {
        console.log(this.instructions);
    }
    attachInterceptor(interceptor) {
        this.interceptors.push(interceptor);
    }
    notifyInterceptor(message) {
        for (const interceptor of this.interceptors) {
            interceptor(message);
        }
    }
    /** Strips ```json ... ``` fences the model sometimes wraps around its JSON. */
    stripFences(raw) {
        return raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
    }
    /**
     * Parses and validates one agent response.
     * Throws an Error with a model-friendly message if it is invalid.
     */
    parseStep(text) {
        let parsed;
        try {
            parsed = JSON.parse(text);
        }
        catch {
            throw new Error('Response was not valid JSON.');
        }
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
            throw new Error('Response must be a JSON object with a string "step" field.');
        }
        const { step: rawStep, text: body, functionName, agentName, input: rawInput } = parsed;
        if (typeof rawStep !== 'string') {
            throw new Error('Response must be a JSON object with a string "step" field.');
        }
        // Normalise case and accept common spelling variants (INITAL / INITIAL, ANALYZE / ANALYSE)
        let step = rawStep.toLowerCase();
        if (step === 'inital')
            step = 'initial';
        if (step === 'analyze')
            step = 'analyse';
        if (isIntermediateStep(step)) {
            if (typeof body !== 'string') {
                throw new Error(`A ${rawStep} step requires a string "text" field.`);
            }
            return { step, text: body };
        }
        if (step === 'output') {
            if (typeof body !== 'string' || !body.trim()) {
                throw new Error('An OUTPUT step requires a non-empty string "text" field.');
            }
            return { step: 'output', text: body };
        }
        if (step === 'tool_request') {
            if (typeof functionName !== 'string' || !functionName) {
                throw new Error('A TOOL_REQUEST requires a string "functionName" field.');
            }
            if (rawInput === undefined || rawInput === null) {
                throw new Error('A TOOL_REQUEST requires an "input" field.');
            }
            return {
                step: 'tool_request',
                functionName,
                // tool executors take a string, so serialise object inputs
                input: typeof rawInput === 'string' ? rawInput : JSON.stringify(rawInput)
            };
        }
        if (step === 'handoff') {
            if (typeof agentName !== 'string' || !agentName) {
                throw new Error('A HANDOFF requires a string "agentName" field.');
            }
            if (rawInput === undefined || rawInput === null) {
                throw new Error('A HANDOFF requires an "input" field.');
            }
            return {
                step: 'handoff',
                agentName,
                input: typeof rawInput === 'string' ? rawInput : JSON.stringify(rawInput)
            };
        }
        throw new Error(`Unknown step "${rawStep}". Use INITIAL, THINK, ANALYSE, TOOL_REQUEST or OUTPUT.`);
    }
    // The explicit return type is required: run() calls itself indirectly through agent.run()
    // (handoffs), so without it TypeScript infers `any` (error TS7023).
    async run(query) {
        // append user query to history
        this.messageHistory.push({
            role: 'user',
            content: query
        });
        for (let i = 0; i < this.MAX_LOOPS; i++) {
            // LLM Response = LLM Call ( sysPrompt + history )
            const response = await this.openai.responses.create({
                model: 'gpt-4o-mini',
                input: [
                    {
                        role: 'system',
                        content: this.instructions
                    },
                    ...this.messageHistory.map(e => ({
                        role: e.role,
                        content: e.content
                    }))
                ]
            });
            const assistantMsg = {
                role: 'assistant',
                content: this.stripFences(response.output_text)
            };
            // append LLM Response to history
            this.messageHistory.push(assistantMsg);
            this.notifyInterceptor(assistantMsg);
            // parse + validate LLM Response
            let parsedResponse;
            try {
                parsedResponse = this.parseStep(assistantMsg.content);
            }
            catch (err) {
                // Feed the error back so the model can correct itself on the next loop
                const errorMsg = {
                    role: 'developer',
                    content: `Invalid response: ${err instanceof Error ? err.message : err} Reply with valid JSON only.`
                };
                this.messageHistory.push(errorMsg);
                this.notifyInterceptor(errorMsg);
                continue;
            }
            if (parsedResponse.step === 'output') {
                return assistantMsg;
            }
            if (parsedResponse.step === 'handoff') {
                const { agentName, input } = parsedResponse;
                const agent = this.agentMap.get(agentName);
                if (!agent) {
                    const errorMsg = {
                        role: 'developer',
                        content: `Error: agent with agent name ${agentName} does not exist.`
                    };
                    this.messageHistory.push(errorMsg);
                    this.notifyInterceptor(errorMsg);
                    continue;
                }
                const res = await agent.run(input);
                console.log(res);
                // Return the sub-agent's final message so the caller (e.g. the orchestrator) can use it
                return res;
            }
            // INITIAL / THINK / ANALYSE are intermediate steps: nothing to execute, let the model continue
            if (parsedResponse.step !== 'tool_request') {
                continue;
            }
            // step === 'tool_request'
            const { functionName, input } = parsedResponse;
            const tool = this.toolMap.get(functionName);
            if (!tool) {
                const errorMsg = {
                    role: 'developer',
                    content: `Error: tool with tool name ${functionName} does not exist.`
                };
                this.messageHistory.push(errorMsg);
                this.notifyInterceptor(errorMsg);
                continue;
            }
            // A throwing tool shouldn't kill the run: report the error to the model so it can recover
            let toolResult;
            try {
                toolResult = await tool.executor(input);
            }
            catch (err) {
                toolResult = `Error: tool ${functionName} failed: ${err instanceof Error ? err.message : err}`;
            }
            const resultMsg = {
                role: 'developer',
                content: JSON.stringify({
                    functionName,
                    input,
                    toolResult
                })
            };
            this.messageHistory.push(resultMsg);
            this.notifyInterceptor(resultMsg);
        }
        return undefined;
    }
}
//# sourceMappingURL=agent.js.map