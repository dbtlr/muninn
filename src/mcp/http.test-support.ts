import { z } from 'zod';

export function mcpCall(method: string, params: object, headers: Record<string, string> = {}) {
  return {
    body: JSON.stringify({ id: 1, jsonrpc: '2.0', method, params }),
    headers: {
      Accept: 'application/json, text/event-stream',
      'Content-Type': 'application/json',
      ...headers,
    },
    method: 'POST',
  };
}

const textContent = z.object({ text: z.string() });
export const toolResponseSchema = z.object({
  result: z.object({
    content: z.array(textContent),
    isError: z.boolean().optional(),
  }),
});
