import 'dotenv/config';
import { ActBuilder } from './app/agent.js';
import type { ActAgent } from './app/agent.js';
import { OrchBuilder } from './app/orchestrator.js';
import type { Orchestrator } from './app/orchestrator.js';
import { weatherTool, cliAccessTool, webSearchTool } from './tools.js';
import { fileTools } from './fileTools.js';

import { PostgresStore } from './app/store.js'

const store = new PostgresStore(process.env.NEON_URL!);



async function init() {
    const codingAgent: ActAgent = new ActBuilder()
        .setInstructions('You are a coding agent.')
        .tool(fileTools)
        .build('codingAgent');

    codingAgent.attachInterceptor((msg) => console.log(`Coding Agent...`));


    const weatherAgent: ActAgent = new ActBuilder()
        .setInstructions("You are a realtime weather fetching agent.")
        .tool([weatherTool])
        .build('weatherAgent');

    weatherAgent.attachInterceptor((msg) => console.log(msg));

    const researchAgent: ActAgent = new ActBuilder()
        .setInstructions("You are a research agent.")
        .tool([webSearchTool])
        .build('researchAgent');

    researchAgent.attachInterceptor((msg) => console.log(msg));


    const orchestrator: Orchestrator = new OrchBuilder()
        .handoff([codingAgent, weatherAgent, researchAgent])
        .withStore(store)
        .build();

    orchestrator.attachInterceptor((msg) => console.log(msg));

    try {
        const res = await orchestrator.run('Can you name some famous characters or people who have the same name as me?', 'user-1', 'chat-1');
        console.log(res);
    } finally {
        await store.close();
    }

}

init().catch(err => {
    console.error(err);
    process.exit(1);
});
