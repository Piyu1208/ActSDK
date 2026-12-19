import type { ActTool } from './app/agent.js';
export declare const weatherTool: ActTool;
export interface WebSearchToolOptions {
    /** Falls back to the TAVILY_API_KEY environment variable. */
    apiKey?: string | undefined;
}
export declare function createWebSearchTool(options?: WebSearchToolOptions): ActTool;
/** Ready-made instance that reads TAVILY_API_KEY. Use createWebSearchTool({ apiKey }) to pass a key directly. */
export declare const webSearchTool: ActTool;
