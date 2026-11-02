// Starting points for the provider form. Every one speaks the OpenAI-compatible
// API, so the gateway has a single code path; "custom" covers any other host.
export const AI_PROVIDERS = {
  ollama: {
    label: "Ollama on this machine or network (free, private)",
    baseUrl: "http://localhost:11434/v1",
    needsKey: false,
  },
  ollama_cloud: {
    label: "Ollama Cloud",
    baseUrl: "https://ollama.com/v1",
    needsKey: true,
  },
  openai: {
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    needsKey: true,
  },
  deepseek: {
    label: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    needsKey: true,
  },
  openrouter: {
    label: "OpenRouter (many models, one key)",
    baseUrl: "https://openrouter.ai/api/v1",
    needsKey: true,
  },
  custom: {
    label: "Other OpenAI-compatible service",
    baseUrl: "",
    needsKey: true,
  },
} as const;
export type AiProvider = keyof typeof AI_PROVIDERS;
