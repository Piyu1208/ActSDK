import 'dotenv/config';
import { describe, it, expect } from "vitest";
import { ActBuilder } from "../src/app/agent.js";


describe("ActAgent", () => {
  it("should return the final output", async () => {
    const agent = new ActBuilder()
      .withOptions({
        baseURL: process.env.OPENAI_BASE_URL ?? 'https://aicredits.in/v1',
        apiKey: process.env.OPENAI_API_KEY!,
      })
      .build("TestAgent");

    const result = await agent.run("Say hello in one sentence.");

    expect(result?.role).toBe("assistant");
    expect(result?.content).toBeTruthy();
  });



  it("should throw an error when API key is missing", () => {
    expect(() => {
        new ActBuilder()
            .withOptions({ apiKey: "" })
            .build("TestAgent");
    }).toThrow();
  })
}, 15000);

