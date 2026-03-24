/**
 * File: replicate_executor.ts
 * Purpose: Replicate API interaction — create predictions, poll results, extract URLs
 * Layer: Infrastructure (External API Gateway)
 * Domain: AI Processing → [virtual try-on, image generation]
 *
 * Data Contract:
 * - Input:  API key (string), ReplicateInput (prompt + images)
 * - Output: Result image URL (string) or throws Error
 * - Authorized consumer: process-tryon Edge Function ONLY
 *
 * Edge Cases: timeout (180s), API rate limit, prediction failure/cancellation
 */

export const REPLICATE_API_BASE = 'https://api.replicate.com/v1'
export const REPLICATE_MODEL = 'google/gemini-2.5-flash-image'

export interface ReplicateInput {
  prompt: string
  image?: string
  images?: string[]
  image_input?: string[]
}

export interface ReplicatePrediction {
  id: string
  status: 'starting' | 'processing' | 'succeeded' | 'failed' | 'canceled'
  output?: string | string[] | null
  error?: string
  urls?: { get: string }
}

/**
 * Create a new Replicate prediction with the given input.
 * Uses 'Prefer: wait=60' for synchronous-style responses when possible.
 */
export async function createReplicatePrediction(
  apiKey: string,
  input: ReplicateInput
): Promise<ReplicatePrediction> {
  const response = await fetch(`${REPLICATE_API_BASE}/models/${REPLICATE_MODEL}/predictions`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'Prefer': 'wait=60',
    },
    body: JSON.stringify({ input }),
  })
  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(`Replicate API error ${response.status}: ${errorText}`)
  }
  return response.json()
}

/**
 * Poll a Replicate prediction until it completes, fails, or times out.
 * @param maxWaitMs  Maximum wait time in milliseconds (default: 180s)
 * @param intervalMs Polling interval in milliseconds (default: 3s)
 */
export async function pollReplicatePrediction(
  apiKey: string,
  predictionId: string,
  maxWaitMs = 180000,
  intervalMs = 3000
): Promise<ReplicatePrediction> {
  const startTime = Date.now()
  while (Date.now() - startTime < maxWaitMs) {
    const response = await fetch(`${REPLICATE_API_BASE}/predictions/${predictionId}`, {
      headers: { 'Authorization': `Bearer ${apiKey}` },
    })
    if (!response.ok) throw new Error(`Poll error ${response.status}: ${await response.text()}`)
    const prediction: ReplicatePrediction = await response.json()
    if (prediction.status === 'succeeded') return prediction
    if (prediction.status === 'failed' || prediction.status === 'canceled') {
      throw new Error(`Prediction ${prediction.status}: ${prediction.error || 'Unknown error'}`)
    }
    await new Promise(resolve => setTimeout(resolve, intervalMs))
  }
  throw new Error('Replicate prediction timeout sau 180 giây')
}

/**
 * Extract the result image URL from Replicate prediction output.
 * Handles both string and array output formats.
 */
export function extractResultUrl(output: string | string[] | null | undefined): string {
  if (!output) throw new Error('Replicate không trả về output')
  if (typeof output === 'string') return output
  if (Array.isArray(output) && output.length > 0) return output[0]
  throw new Error('Replicate output format không hợp lệ')
}

/**
 * Execute a full Replicate prediction with retry logic.
 * Creates prediction → polls if needed → extracts result URL.
 * Retries once on failure for transient errors.
 */
export async function executeWithRetry(
  apiKey: string,
  input: ReplicateInput,
  maxRetries = 1
): Promise<string> {
  let lastError: Error | null = null

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const prediction = await createReplicatePrediction(apiKey, input)

      let result: ReplicatePrediction
      if (prediction.status === 'succeeded') {
        result = prediction
      } else {
        result = await pollReplicatePrediction(apiKey, prediction.id)
      }

      return extractResultUrl(result.output)
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err))
      console.error(`[ReplicateExecutor] Attempt ${attempt + 1} failed:`, lastError.message)

      if (attempt < maxRetries) {
        // Wait before retry (exponential backoff: 2s, 4s, ...)
        await new Promise(resolve => setTimeout(resolve, 2000 * (attempt + 1)))
      }
    }
  }

  throw lastError || new Error('Replicate execution failed')
}
