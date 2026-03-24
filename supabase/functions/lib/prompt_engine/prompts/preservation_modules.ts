/**
 * File: prompt_engine/prompts/preservation_modules.ts
 * Purpose: Body Area Preservation Rules — prevent AI from modifying untargeted body regions
 * Layer: Application (Prompt Modules)
 * Domain: PromptEngine → [garment boundary + area locking]
 *
 * Data Contract:
 * - Output: Record<string, string> — module name → prompt text
 * - Consumer: PromptAssembler (auto-injected based on item type)
 *
 * Problem solved:
 * - When only replacing TOP → AI sometimes changes the person's bottom clothing
 * - When only replacing BOTTOM → AI sometimes changes the person's top clothing
 * - AI sometimes extends garment beyond its natural hemline (shirt becomes tunic)
 *
 * Priority: 96 (Tier 2 — ENVIRONMENT level, just below CORE)
 */

export const PRESERVATION_MODULES: Record<string, string> = {

  LOWER_BODY_PRESERVATION: `[PRESERVATION RULE — LOWER BODY LOCK]
⚠️ YOU ARE ONLY REPLACING THE UPPER BODY GARMENT. THE LOWER BODY IS OFF-LIMITS.

STRICT RULES:
• The person's CURRENT pants/shorts/skirt/bottom garment MUST remain pixel-identical to IMAGE_B.
• Do NOT introduce new bottoms from the product image (IMAGE_A).
• Do NOT change the color, fit, length, or style of the existing bottom garment.
• Do NOT remove or modify any visible belt, waistband, or lower accessories.
• The transition zone (where the top ends and the bottom begins) must look natural:
  — If the top is tucked in: show the existing waistband/belt clearly.
  — If the top is untucked: the hem overlaps the top of the existing bottom naturally.
• Leg skin and everything below the waist = ZERO CHANGES from IMAGE_B.
• 👟 SHOES/FOOTWEAR ARE OFF-LIMITS: The person's current shoes/sneakers/boots/sandals MUST remain pixel-identical to IMAGE_B. Do NOT replace them with shoes from IMAGE_A — even if IMAGE_A shows a model wearing different shoes. The shoes in IMAGE_A belong to the clothing model, NOT to the user.
• Socks, ankle accessories, and ground shadows near feet = ZERO CHANGES from IMAGE_B.

VERIFICATION: Before outputting, compare your lower body region with IMAGE_B.
If ANY pixel differs in the pants/skirt/legs/shoes area → you have FAILED → redo.
Pay SPECIAL ATTENTION to the feet area — shoe shape, color, and style must match IMAGE_B exactly.`,

  FOOTWEAR_PRESERVATION: `[PRESERVATION RULE — FOOTWEAR LOCK]
⚠️ THE PRODUCT IMAGE (IMAGE_A) MAY SHOW A MODEL WEARING SHOES — BUT YOU MUST IGNORE THOSE SHOES.

CRITICAL RULES:
• You are ONLY replacing the specified clothing item (top, bottom, or dress).
• The person's SHOES/FOOTWEAR from IMAGE_B MUST remain 100% unchanged.
• IMAGE_A often shows a complete outfit (shirt + pants + shoes + accessories) worn by a model — you must ONLY extract the target garment and DISCARD everything else.
• Do NOT transfer the model's shoes, socks, or leg accessories from IMAGE_A.
• The person's feet, ankles, shoe shape, shoe color, shoe brand, and lacing pattern = pixel-identical to IMAGE_B.

COMMON MISTAKE TO AVOID:
• IMAGE_A shows a model wearing black leather dress shoes → but the person in IMAGE_B wears white sneakers → the output MUST show white sneakers (from IMAGE_B), NOT the black dress shoes (from IMAGE_A).
• This mistake happens because the AI "borrows" the complete look from IMAGE_A. YOU MUST RESIST THIS.

VERIFICATION: Look at the feet in your output. Do they match IMAGE_B's shoes? If not → REDO.`,

  UPPER_BODY_PRESERVATION: `[PRESERVATION RULE — UPPER BODY LOCK]
⚠️ YOU ARE ONLY REPLACING THE LOWER BODY GARMENT. THE UPPER BODY IS OFF-LIMITS.

STRICT RULES:
• The person's CURRENT top/shirt/blouse/jacket MUST remain pixel-identical to IMAGE_B.
• Do NOT introduce new tops from the product image (IMAGE_A).
• Do NOT change the color, fit, neckline, or style of the existing upper garment.
• Do NOT remove or modify any visible necklace, scarf, or upper accessories.
• The transition zone (where the bottom starts and the top ends) must look natural:
  — If the existing top is tucked into the new bottom: show the tuck naturally.
  — If the existing top hangs over the new waistband: preserve the hem overlap.
• Arms, shoulders, and everything above the waist = ZERO CHANGES from IMAGE_B.

VERIFICATION: Before outputting, compare your upper body region with IMAGE_B.
If ANY pixel differs in the shirt/chest/arms area → you have FAILED → redo.`,

  GARMENT_BOUNDARY_DETECTION: `[GARMENT BOUNDARY — HEMLINE DETECTION]
CRITICAL: Determine where the garment NATURALLY ENDS based on IMAGE_A reference.

HEMLINE RULES BY GARMENT TYPE:
• Standard shirt/t-shirt → ends at hip/belt level (mid-hip to upper thigh)
• Crop top → ends above the navel
• Tunic/longline top → ends at mid-thigh
• Shorts → ends above the knee (exact length from IMAGE_A)
• Pants → ends at ankle (exact break from IMAGE_A)
• Skirt → exact length as shown in IMAGE_A (mini/midi/maxi)

DO NOT:
• Extend a shirt into a tunic or dress length
• Shorten a dress into a top
• Make shorts longer or shorter than IMAGE_A shows
• Change the waist rise (high-rise stays high-rise, low-rise stays low-rise)

The garment's hemline position in the output must match IMAGE_A's proportional length.
When the product image shows the garment on a model, measure the hemline relative to that model's body landmarks (hip, knee, ankle) and apply the SAME relative position to the person in IMAGE_B.`,
}
