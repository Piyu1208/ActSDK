import type { ActTool } from './app/agent.js';
export interface FileToolsOptions {
    /** Folder the tools operate in. Defaults to process.cwd() at the time createFileTools() is called. */
    rootDir?: string | undefined;
    /** Block paths (including symlinks) that resolve outside rootDir. Defaults to true. Set to false ONLY inside a sandbox (Docker/VM). */
    restrictToRoot?: boolean | undefined;
    /** Ask before deleting a file. Defaults to true. */
    requireDeleteApproval?: boolean | undefined;
    /** Custom approval hook (e.g. a UI prompt). Defaults to a terminal y/N prompt. */
    approve?: ((message: string) => Promise<boolean>) | undefined;
    /** Allow access to .env* files and .git. Defaults to false, so secrets are never sent to the model. */
    allowSensitiveFiles?: boolean | undefined;
}
export declare function createFileTools(options?: FileToolsOptions): ActTool[];
/** Ready-made set rooted at process.cwd() with safe defaults. Use createFileTools({ rootDir }) to customise. */
export declare const fileTools: ActTool[];
