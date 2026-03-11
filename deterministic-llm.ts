/**
 * Deterministic LLM Configuration Module
 * 
 * Ensures that identical CV files always produce identical extraction results
 * by enforcing strict LLM parameters:
 * - temperature = 0 (no randomness)
 * - top_p = 1 (full probability distribution)
 * - frequency_penalty = 0 (no penalty for repeated tokens)
 * - presence_penalty = 0 (no penalty for token presence)
 */

export interface DeterministicLLMConfig {
  temperature: number;
  top_p: number;
  frequency_penalty: number;
  presence_penalty: number;
  model?: string;
}

/**
 * Get deterministic LLM configuration
 * These settings ensure reproducible results for identical inputs
 */
export function getDeterministicLLMConfig(): DeterministicLLMConfig {
  return {
    temperature: 0,        // No randomness - always pick highest probability token
    top_p: 1,              // Use full probability distribution
    frequency_penalty: 0,  // No penalty for repeated tokens
    presence_penalty: 0,   // No penalty for token presence
    model: 'gpt-4-turbo',  // Use consistent model
  };
}

/**
 * Validate LLM configuration is deterministic
 * Throws error if configuration would produce non-deterministic results
 */
export function validateDeterministicConfig(config: any): boolean {
  if (config.temperature !== 0) {
    throw new Error(`Invalid temperature: ${config.temperature}. Must be 0 for deterministic mode.`);
  }
  if (config.top_p !== 1) {
    throw new Error(`Invalid top_p: ${config.top_p}. Must be 1 for deterministic mode.`);
  }
  if (config.frequency_penalty !== 0) {
    throw new Error(`Invalid frequency_penalty: ${config.frequency_penalty}. Must be 0 for deterministic mode.`);
  }
  if (config.presence_penalty !== 0) {
    throw new Error(`Invalid presence_penalty: ${config.presence_penalty}. Must be 0 for deterministic mode.`);
  }
  return true;
}

/**
 * Create LLM invocation parameters with deterministic settings
 * Used when calling invokeLLM from _core/llm.ts
 */
export function createDeterministicLLMParams(messages: any[], responseFormat?: any) {
  const config = getDeterministicLLMConfig();
  
  return {
    messages,
    temperature: config.temperature,
    top_p: config.top_p,
    frequency_penalty: config.frequency_penalty,
    presence_penalty: config.presence_penalty,
    ...(responseFormat && { response_format: responseFormat }),
  };
}
