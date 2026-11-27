/**
 * OpenAI Service
 *
 * Thin wrappers over the `aiChat` Cloud Function (see lib/ai-proxy.ts). The
 * OpenAI key lives on the server — nothing here talks to OpenAI directly.
 */

import { aiChat } from './ai-proxy';

type Options = { model?: string; temperature?: number; maxTokens?: number };

/**
 * AI is configured server-side, so this is always true. If the user is signed
 * out or the function fails, the call itself throws and callers handle it.
 */
export function isOpenAIConfigured(): boolean {
  return true;
}

/**
 * Call OpenAI with structured JSON output
 */
export async function callOpenAI<T = any>(
  systemPrompt: string,
  userPrompt: string,
  options?: Options
): Promise<T> {
  try {
    const content = await aiChat(
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      { ...options, json: true }
    );
    return JSON.parse(content) as T;
  } catch (error: any) {
    console.error('OpenAI API error:', error);
    throw new Error(`OpenAI API call failed: ${error.message}`);
  }
}

/**
 * Call OpenAI with text output (no JSON parsing)
 */
export async function callOpenAIText(
  systemPrompt: string,
  userPrompt: string,
  options?: Options
): Promise<string> {
  try {
    return await aiChat(
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      options
    );
  } catch (error: any) {
    console.error('OpenAI API error:', error);
    throw new Error(`OpenAI API call failed: ${error.message}`);
  }
}

/**
 * Chat completion with full message history (for multi-turn)
 */
export async function callOpenAIChat(
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  options?: Options
): Promise<string> {
  try {
    return await aiChat(messages, { ...options, maxTokens: options?.maxTokens ?? 1024 });
  } catch (error: any) {
    console.error('OpenAI chat error:', error);
    throw new Error(`Chat failed: ${error.message}`);
  }
}

/**
 * Estimate token count (rough approximation)
 */
export function estimateTokens(text: string): number {
  // Rough estimate: ~4 characters per token
  return Math.ceil(text.length / 4);
}
