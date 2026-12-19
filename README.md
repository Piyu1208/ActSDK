# actionsdk

A lightweight TypeScript SDK for building tool-using AI agents and orchestrators. Define agents with their own instructions and tools, then let an orchestrator hand work off to the right one. Conversations can be persisted with a pluggable session store.

- Fluent builders for agents and orchestrators
- Tools are plain objects with an async `executor`
- Orchestrator that routes requests to specialist agents
- Optional session persistence (PostgreSQL and MongoDB stores included, or bring your own)
- Works with OpenAI or any OpenAI-compatible provider that supports the Responses API

## Requirements

- Node.js 22 or newer
- An API key for your provider

## Installation

```bash
npm install actionsdk
```

## Quick start

```ts
import { ActBuilder, OrchBuilder, weatherTool } from 'actionsdk';

const weatherAgent = new ActBuilder()
    .setInstructions('You are a realtime weather agent.')
    .tool([weatherTool])
    .build('weatherAgent');

const orchestrator = new OrchBuilder()
    .handoff([weatherAgent])
    .build();

const result = await orchestrator.run("What's the weather in Tokyo?");
console.log(result?.content);
```

Set your key before running:

```bash
export OPENAI_API_KEY=sk-...
```

`run()` resolves to the final message, or `undefined` if the loop limit was reached. The message `content` is a JSON string of the form `{ "step": "output", "text": "..." }`, so read the answer from its `text` field:

```ts
const answer = result ? JSON.parse(result.content).text : 'No answer';
```

## Configuration

Both `ActBuilder` and `OrchBuilder` accept the same options through `withOptions()`:

```ts
const options = {
    apiKey: process.env.MY_KEY,                // default: OPENAI_API_KEY
    baseURL: 'https://api.example.com/v1',     // default: OPENAI_BASE_URL, then the OpenAI endpoint
    model: 'gpt-4o-mini',                      // default: 'gpt-4o-mini'
    maxLoops: 20,                              // default: 20 model calls per run
};

const agent = new ActBuilder().withOptions(options) /* ... */.build('myAgent');
const orchestrator = new OrchBuilder().withOptions(options) /* ... */.build();
```

| Option     | Default                       | Description                                   |
| ---------- | ----------------------------- | --------------------------------------------- |
| `apiKey`   | `OPENAI_API_KEY`              | API key for the provider                      |
| `baseURL`  | `OPENAI_BASE_URL` or OpenAI   | Use this to point at a compatible provider    |
| `model`    | `gpt-4o-mini`                 | Model used for every call                     |
| `maxLoops` | `20`                          | Maximum model calls before `run()` gives up   |

If no API key is found, building an agent or orchestrator throws a descriptive error.

## Environment variables

| Variable          | Used by                                      |
| ----------------- | -------------------------------------------- |
| `OPENAI_API_KEY`  | Agents and orchestrator (unless `apiKey` set) |
| `OPENAI_BASE_URL` | Optional custom endpoint                     |
| `TAVILY_API_KEY`  | `webSearchTool`                              |

The SDK never loads `.env` files itself. Load them in your app, for example with `import 'dotenv/config'`.

## Built-in tools

| Tool             | Description                                               |
| ---------------- | --------------------------------------------------------- |
| `weatherTool`    | Current weather for a city (Open-Meteo, no key needed)    |
| `webSearchTool`  | Web search via Tavily (needs `TAVILY_API_KEY`)            |

To pass a Tavily key directly instead of using the environment:

```ts
import { createWebSearchTool } from 'actionsdk';

const search = createWebSearchTool({ apiKey: 'tvly-...' });
```

## Writing your own tool

A tool is an object with a name, a description for the model, and an executor that takes a string and returns a string:

```ts
import type { ActTool } from 'actionsdk';

export const timeTool: ActTool = {
    name: 'currentTime',
    description: 'Returns the current time as an ISO string',
    doc: 'currentTime(timezone?: string): string',
    async executor(input) {
        const timeZone = input.trim() || 'UTC';
        return new Date().toLocaleString('en-US', { timeZone });
    },
};
```

Rules of thumb:

- The model sends the tool a single string. If it sends an object, it is serialised to JSON for you.
- If an executor throws, the error message is reported to the model so it can recover instead of crashing the run.
- Describe the expected input in `description` or `doc`. The model only knows what you tell it.

## Agents and orchestration

An agent has instructions and tools. An orchestrator holds several agents and decides which one should handle each request.

```ts
const orchestrator = new OrchBuilder()
    .handoff([codingAgent, weatherAgent, researchAgent])
    .build();
```

Agents can also hand off to other agents directly with `ActBuilder.handoff([...])`.

## Interceptors

Attach an interceptor to observe every message an agent or orchestrator produces, such as model responses, tool results and errors:

```ts
agent.attachInterceptor((msg) => console.log(msg.role, msg.content));
orchestrator.attachInterceptor((msg) => console.log(msg));
```

## Persisting conversations

Pass a store to the orchestrator and call `run()` with a user ID and a session ID. History is loaded before the run and the final turn is saved afterwards. The store is only used when both IDs are provided.

```ts
import { OrchBuilder, PostgresStore } from 'actionsdk';

const store = new PostgresStore(process.env.DATABASE_URL!);

const orchestrator = new OrchBuilder()
    .handoff([weatherAgent])
    .withStore(store)
    .build();

await orchestrator.run('Hello!', 'user-123', 'session-abc');
await store.close();
```

The PostgreSQL store creates its table (`agent_messages` by default) on first use.

MongoDB works the same way:

```ts
import { MongoClient } from 'mongodb';
import { MongoStore } from 'actionsdk';

const client = new MongoClient(process.env.MONGO_URL!);
const store = new MongoStore(client.db('myapp'));
```

### Custom stores

Implement `SessionStore` to use any backend:

```ts
import type { SessionStore, ActMessage } from 'actionsdk';

class MyStore implements SessionStore {
    async load(userId: string, sessionId: string): Promise<ActMessage[]> {
        // return the saved messages for this session, oldest first
        return [];
    }
    async append(userId: string, sessionId: string, msgs: ActMessage[]): Promise<void> {
        // persist the new messages
    }
}
```

## Interactive console

For quick experiments, `orchestrator.chat()` starts a simple terminal chat loop. Type `exit` to quit.

```ts
await orchestrator.chat();
```

## Exports

- Classes: `ActBuilder`, `ActAgent`, `OrchBuilder`, `Orchestrator`, `PostgresStore`, `MongoStore`
- Tools: `weatherTool`, `webSearchTool`, `createWebSearchTool`
- Types: `ActTool`, `ActMessage`, `Interceptor`, `ActAgentOptions`, `SessionStore`, `WebSearchToolOptions`

## Notes

- Models are asked to reply in a JSON step format. Invalid replies are fed back to the model so it can correct itself.
- The provider must support the OpenAI Responses API (`responses.create`).
- Tools run with your process's permissions. Only give agents tools you are comfortable with them using.

## License

ISC