import 'dotenv/config';
import { ActBuilder } from './app/agent.js';
import type { ActAgent } from './app/agent.js';
import { OrchBuilder } from './app/orchestrator.js';
import type { Orchestrator } from './app/orchestrator.js';
import { weatherTool, cliAccessTool, webSearchTool } from './tools.js';
import { fileTools } from './fileTools.js';

import { MongoClient } from 'mongodb';
import { MongoStore } from './app/store.js'

const client = new MongoClient('mongodb+srv://piyu22551_db_user:6wwlVP9RC54OgNEZ@cluster0.torsvy3.mongodb.net/');
await client.connect();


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
        .withStore(new MongoStore(client.db('myapp')))
        .build();

    orchestrator.attachInterceptor((msg) => console.log(msg));

    try {

        const res = await orchestrator.run('What is my name?', 'chat-1');
        console.log(res);
    } finally {
        await client.close();
    }

}

init().catch(err => {
    console.error(err);
    process.exit(1);
});
