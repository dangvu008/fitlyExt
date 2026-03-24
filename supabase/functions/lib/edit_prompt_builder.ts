/**
 * File: edit_prompt_builder.ts
 * Purpose: Build edit prompts for preset-based outfit editing (no user text input)
 * Layer: Application (Prompt Construction)
 * Domain: Edit Mode → AI prompt
 *
 * Data Contract:
 * - Input: presetText (string) — hardcoded preset from UI buttons (safe, not user-typed)
 * - Output: string — complete AI prompt
 *
 * Security: No sanitization needed — presets are hardcoded in HTML data-suggestion attributes
 * Reference: remix-of-style-try-on/edit-try-on-result
 */

// =============================================
// STANDARD EDIT PROMPT (1 image — result only)
// =============================================

export function buildIsolatedEditPrompt(presetText: string): string {
    return `IMAGE EDITING TASK - FIX VIRTUAL TRY-ON RESULT

CURRENT IMAGE: This is a virtual try-on result that needs correction.

USER FEEDBACK: "${presetText}"

INSTRUCTIONS:
1. Fix the issues mentioned by the user
2. Keep the person's face and identity EXACTLY the same
3. Make the result look natural and photorealistic
4. Shoes must be ON the feet, not beside the person
5. Colors must match the original clothing reference images

CRITICAL CONSTRAINTS:
- FACE & IDENTITY: Keep PIXEL-IDENTICAL face. Do NOT alter face shape, skin color, or features.
- BODY: Same shape, pose, proportions, skin tone.
- BACKGROUND: Completely unchanged. Same camera angle and lighting.
- SCOPE: ONLY change what the edit request specifically asks.
- QUALITY: Photorealistic output, no AI artifacts, seamless blending.
- SAFETY: Do NOT generate NSFW, violent, or harmful content.

Apply the user's requested changes and output ONE corrected image.`
}

// =============================================
// EDIT PROMPT WITH FACE REFERENCE (2 images)
// =============================================

/**
 * Build an edit prompt that uses a REFERENCE image for face identity preservation.
 * IMAGE 1 = current outfit to edit, IMAGE 2 = original person's photo (identity reference).
 */
export function buildIsolatedEditPromptWithReference(presetText: string): string {
    return `IMAGE EDITING TASK - FIX VIRTUAL TRY-ON RESULT

You will receive TWO images:
- IMAGE 1 (first image): The current outfit image that needs to be edited
- IMAGE 2 (second image): The ORIGINAL person's unedited photo — this is the IDENTITY REFERENCE

USER FEEDBACK: "${presetText}"

INSTRUCTIONS:
1. Fix the issues mentioned by the user in IMAGE 1
2. Keep the person's face and identity EXACTLY matching IMAGE 2
3. Make the result look natural and photorealistic
4. Shoes must be ON the feet, not beside the person
5. Colors must match the original clothing reference images

CRITICAL CONSTRAINTS:
- FACE & IDENTITY (SACRED — HIGHEST PRIORITY):
  The person's face in the output MUST match IMAGE 2 EXACTLY.
  Copy face pixel-perfectly from IMAGE 2: same eyes, nose, mouth, jawline, expression, skin tone.
  Hair: same color, length, style as IMAGE 2 — ZERO changes.
  When removing items near the face, reconstruct based on IMAGE 2.
- BODY: Same shape, pose, proportions, skin tone as IMAGE 1.
- BACKGROUND: Completely unchanged from IMAGE 1.
- SCOPE: ONLY change what the edit request specifically asks.
- QUALITY: Photorealistic output, no AI artifacts, seamless blending.
- SAFETY: Do NOT generate NSFW, violent, or harmful content.

Apply the user's requested changes and output ONE corrected image.`
}
