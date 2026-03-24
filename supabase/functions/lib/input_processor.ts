/**
 * File: input_processor.ts
 * Purpose: Validate and sanitize inputs for Edge Functions
 * Layer: Application (Input Validation)
 * Domain: Security → [all Edge Functions]
 *
 * Data Contract:
 * - Input:  Raw strings, image data
 * - Output: Sanitized/validated values or error
 * - Authorized consumer: Edge Functions ONLY
 *
 * Security: Prompt injection detection, length limits, character sanitization
 */

// @ts-ignore: Deno runtime import
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

/**
 * Sanitize user input strings — detect prompt injection and enforce length limits.
 */
export function sanitizeInput(
  input: string,
  maxLength: number
): { valid: boolean; sanitized: string; error?: string } {
  if (!input) return { valid: true, sanitized: '' }

  if (input.length > maxLength) {
    return { valid: false, sanitized: '', error: `vượt quá ${maxLength} ký tự` }
  }

  // Detect common prompt injection keywords
  const suspiciousRegex = /ignore.*instruction|bypass|system prompt|system message|jailbreak|forget.*previous|new instruction/i
  if (suspiciousRegex.test(input)) {
    return { valid: false, sanitized: '', error: 'chứa nội dung không được phép vi phạm chính sách bảo mật' }
  }

  // Basic sanitization: remove quotes and backslashes
  const sanitized = input.replace(/["'\\]/g, '')
  return { valid: true, sanitized: sanitized.trim() }
}

/**
 * Generate a cache key from model image data, clothing images data, and quality.
 * Uses the full normalized payload to avoid false cache hits between
 * different images that happen to share the same leading bytes.
 */
export async function generateCacheKey(
  modelImageData: string,
  clothingImagesData: string[],
  quality: string
): Promise<string> {
  const content = [
    `model:${normalizeCacheInput(modelImageData)}`,
    ...clothingImagesData.map((img, index) => `clothing_${index}:${normalizeCacheInput(img)}`),
    `quality:${normalizeCacheInput(quality)}`,
  ].join('|')
  const encoder = new TextEncoder()
  const data = encoder.encode(content)
  const hashBuffer = await crypto.subtle.digest('SHA-256', data)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32)
}

function normalizeCacheInput(input: string): string {
  return String(input || '').trim()
}

/**
 * Upload a base64-encoded image to Supabase Storage.
 * Returns the public URL of the uploaded file.
 */
export async function uploadBase64ToStorage(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  base64Data: string,
  _folder: string,
  mimeType = 'image/jpeg'
): Promise<string> {
  const cleanBase64 = base64Data.replace(/^data:image\/\w+;base64,/, '')
  const bytes = Uint8Array.from(atob(cleanBase64), c => c.charCodeAt(0))
  const ext = mimeType.includes('png') ? 'png' : 'jpg'
  const filename = `${crypto.randomUUID()}.${ext}`
  const path = `${userId}/temp-inputs/${filename}`
  const { error } = await supabase.storage
    .from('user-models')
    .upload(path, bytes, { contentType: mimeType, upsert: false })
  if (error) throw new Error(`Storage upload failed: ${error.message}`)
  const { data: { publicUrl } } = supabase.storage.from('user-models').getPublicUrl(path)
  return publicUrl
}

/**
 * Upload an image from URL to Supabase Storage (tryon-results bucket).
 * Fetches the image, then stores it permanently.
 * Returns the public URL of the uploaded file.
 */
export async function uploadUrlToStorage(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  imageUrl: string,
  _folder: string
): Promise<string> {
  const imgResponse = await fetch(imageUrl)
  if (!imgResponse.ok) throw new Error(`Không fetch được ảnh: ${imageUrl}`)
  const contentType = imgResponse.headers.get('content-type') || 'image/jpeg'
  const bytes = new Uint8Array(await imgResponse.arrayBuffer())
  const ext = contentType.includes('png') ? 'png' : 'jpg'
  const filename = `${crypto.randomUUID()}.${ext}`
  const path = `${userId}/${filename}`
  const { error } = await supabase.storage
    .from('tryon-results')
    .upload(path, bytes, { contentType, upsert: false })
  if (error) throw new Error(`Storage upload failed: ${error.message}`)
  const { data: { publicUrl } } = supabase.storage.from('tryon-results').getPublicUrl(path)
  return publicUrl
}
