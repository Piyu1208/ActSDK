import 'dotenv/config';
import { ActBuilder, OrchBuilder, PostgresStore, weatherTool, webSearchTool, fileTools } from '../src/index.js';
import type { ActAgent, ActAgentOptions, Orchestrator } from '../src/index.js';

// Needs OPENAI_API_KEY, TAVILY_API_KEY and NEON_URL in your .env
const neonUrl = process.env.NEON_URL;
if (!neonUrl) throw new Error('NEON_URL is not set in .env');

const store = new PostgresStore(neonUrl);

// Shared provider settings for every agent and the orchestrator.
// apiKey falls back to OPENAI_API_KEY, so it is not repeated here.
const options: ActAgentOptions = {
    baseURL: process.env.OPENAI_BASE_URL ?? 'https://aicredits.in/v1',
    model: 'gpt-4o-mini',
    maxLoops: 20,
};

async function init() {
    const codingAgent: ActAgent = new ActBuilder()
        .withOptions(options)
        .setInstructions('You are a coding agent.')
        .tool(fileTools)
        .build('codingAgent');

    codingAgent.attachInterceptor(() => console.log('Coding Agent...'));

    const weatherAgent: ActAgent = new ActBuilder()
        .withOptions(options)
        .setInstructions('You are a realtime weather fetching agent.')
        .tool([weatherTool])
        .build('weatherAgent');

    weatherAgent.attachInterceptor((msg) => console.log(msg));

    const researchAgent: ActAgent = new ActBuilder()
        .withOptions(options)
        .setInstructions('You are a research agent.')
        .tool([webSearchTool])
        .build('researchAgent');

    researchAgent.attachInterceptor((msg) => console.log(msg));

    const orchestrator: Orchestrator = new OrchBuilder()
        .withOptions(options)
        .handoff([codingAgent, weatherAgent, researchAgent])
        .withStore(store)
        .build();

    orchestrator.attachInterceptor((msg) => console.log(msg));

    try {
        // The store is only used when both userId and sessionId are passed
        const res = await orchestrator.run('Is Dune 3 worth watching?', 'demo-user', 'demo-session');
        console.log(res);
    } finally {
        await store.close();
    }
}

init().catch(err => {
    console.error(err);
    process.exit(1);
});