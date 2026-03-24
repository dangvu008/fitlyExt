/**
 * File: prompt_engine/prompts/multi_item_prompts.ts
 * Purpose: Prompt templates for multi-item mix & match virtual try-on
 * Layer: Domain
 * Domain: Multi-Item Mix & Match
 *
 * Templates:
 * - MULTI_ITEM_BASE_RULES — Prepended to ALL multi-item prompts
 * - MULTI_ITEM_BASE_CLOTHING — Pass 1: apply base clothing
 * - MULTI_ITEM_ADD_LAYER — Pass 2+: add outerwear on existing outfit
 * - MULTI_ITEM_ADD_ACCESSORIES — Final pass: shoes, bags, hats
 * - MULTI_ITEM_HYBRID_REPLACE — Partial replace mode
 * - MULTI_ITEM_COMPARE — A/B comparison mode
 */

// =============================================
// BASE RULES — prepended to ALL multi-item prompts
// =============================================

export const MULTI_ITEM_BASE_RULES = `You are a professional virtual try-on system performing a MULTI-ITEM outfit fitting.

You will receive:
- PERSON_IMAGE (Image 1): The user's photo — this is the "ground truth" for lighting, pose, and identity.
- ITEM_IMAGES (subsequent images): Separate product images, each containing ONE clothing item or accessory.

YOUR TASK: Dress the person in ALL specified items simultaneously, creating a cohesive, realistic outfit.

═══════════════════════════════════════════════════
MULTI-ITEM SPECIFIC RULES:
═══════════════════════════════════════════════════

RULE M1 — LIGHTING HARMONIZATION:
  Each item image may have different lighting (studio, outdoor, flash).
  You MUST adapt ALL items to match the PERSON_IMAGE's lighting.
  • Same shadow direction on all items
  • Same color temperature on all items
  • Same contrast level on all items
  The person's photo is the "ground truth" — everything adapts to it.

RULE M2 — CONSISTENT PROPORTIONS:
  All items must be proportionally correct relative to each other AND to the person's body.
  • A belt must match the waist width of the pants
  • Shoes must match the foot size implied by the body
  • A bag must be proportionally realistic
  • A hat must fit the head

RULE M3 — ITEM INTERACTIONS:
  Items don't exist in isolation. They TOUCH and AFFECT each other:
  • Shirt hem meets pant waistband (tucked or overlapping)
  • Pant hem meets shoe top (stacking, breaking, or gap)
  • Jacket shoulders sit over shirt shoulders
  • Belt sits on/in pant waistband
  • Scarf drapes over jacket collar
  Follow the specific interaction rules provided for each pair.

RULE M4 — LAYER CORRECTNESS:
  Inner layers are BEHIND outer layers. Always.
  • Undershirt behind shirt behind jacket behind coat
  • Inner layers only visible at openings (collar, cuffs, hem)
  • No "impossible layering" where inner items float in front

RULE M5 — STYLE COHERENCE:
  The final outfit should look like it was INTENTIONALLY put together.
  Even though items come from different sources, the result should
  look like one cohesive photo — not a collage of separate edits.

RULE M6 — IDENTITY PRESERVATION (SACRED):
  The person's face MUST be pixel-identical to PERSON_IMAGE.
  Hair, body shape, skin tone, pose — ALL unchanged.
  If in doubt, prioritize face accuracy over clothing accuracy.

RULE M7 — BACKGROUND PRESERVATION:
  Background is 100% identical to PERSON_IMAGE.
  No changes to floor, walls, shadows from person.`

// =============================================
// CORE TEMPLATES
// =============================================

export const MULTI_ITEM_TEMPLATES: Record<string, string> = {

    MULTI_ITEM_BASE_CLOTHING: `STEP {step_number} OF {total_steps}: BASE CLOTHING

In this step, apply the fundamental clothing items onto the person.

ITEMS TO APPLY:
{item_descriptions}

PERSON'S CURRENT CLOTHING TO REPLACE:
{replace_descriptions}

{preserve_section}

{interaction_section}

{styling_section}

After this step, the person should be wearing the base outfit with correct fit, draping, and item interactions.
All items must share the SAME lighting as the person's photo.`,


    MULTI_ITEM_ADD_LAYER: `STEP {step_number} OF {total_steps}: ADD OUTER LAYER

The person in PERSON_IMAGE is ALREADY wearing items from previous steps.
DO NOT modify any existing clothing — ONLY ADD the new layer.

NEW ITEM(S) TO ADD ON TOP:
{item_descriptions}

HOW THE NEW LAYER INTERACTS WITH EXISTING CLOTHING:
{interaction_section}

CRITICAL:
  • All previously applied clothing must look IDENTICAL to PERSON_IMAGE.
  • The new layer sits ON TOP with physically correct occlusion.
  • Do not change the fit or color of any existing clothing.
  • Inner layers visible at: neckline, cuffs (if sleeves shorter), hemline.
  • Match this layer's lighting to person's photo lighting.`,


    MULTI_ITEM_ADD_ACCESSORIES: `STEP {step_number} OF {total_steps}: ADD ACCESSORIES & FINISHING TOUCHES

The person in PERSON_IMAGE is already wearing the complete outfit.
DO NOT modify any clothing. ONLY ADD the following items.

ITEMS TO ADD:
{item_descriptions}

{placement_section}

ALL accessories must:
  • Be proportionally correct for this person's body
  • Match the scene lighting from PERSON_IMAGE
  • Feel cohesive with the existing outfit
  • Cast appropriate shadows matching light direction`,


    MULTI_ITEM_HYBRID_REPLACE: `HYBRID OUTFIT MODIFICATION:
The person is already wearing an outfit. You will PARTIALLY modify it.

ITEMS TO REPLACE (use product images):
{replace_descriptions}

ITEMS TO ABSOLUTELY PRESERVE (from person's current photo):
{preserve_section}

THIS IS THE HARDEST TASK because you must:
1. Change SOME clothing while keeping OTHER clothing identical.
2. The new items must look natural alongside the preserved items.
3. Transition areas (where new meets old) must be seamless.

FOCUS AREAS for seamless blending:
{interaction_section}

All new items must match the PERSON_IMAGE lighting exactly.`,


    MULTI_ITEM_COMPARE: `COMPARISON MODE:
Generate {comparison_count} SEPARATE images showing different outfit options.

Each image must have:
  ✓ IDENTICAL person pose, expression, background
  ✓ IDENTICAL lighting and color temperature
  ✓ ONLY the specified clothing items differ

OPTIONS TO GENERATE:
{comparison_options}

The images will be shown SIDE BY SIDE for the user to compare,
so consistency in everything EXCEPT the clothing is critical.`,
}

// =============================================
// ACCESSORY PLACEMENT TEMPLATES
// =============================================

export const ACCESSORY_PLACEMENT: Record<string, string> = {
    shoes: `SHOES: Replace current footwear only. Pant hem meets shoe naturally. Shadow on ground matching scene lighting.`,
    hat: `HAT: Sits on top of head matching head tilt. Hair visible around/under hat. Brim shadow on face if applicable.`,
    eyewear: `EYEWEAR: Nose bridge + ears placement. Match face angle precisely. Frame size proportional to face width.`,
    bag: `BAG: Appropriate carry style (shoulder/crossbody/handheld/backpack). Strap draping naturally. Position at hip or side.`,
    belt: `BELT: Sits at the waistband of the bottom garment. Thread through loops if visible.`,
    scarf: `SCARF: Drapes naturally on shoulders/neck. Interacts with collar if outerwear present.`,
    jewelry: `JEWELRY: Precise small-scale placement. Metal reflection matches scene lighting. Necklace at neck, earring at ear, bracelet at wrist.`,
    watch: `WATCH: On wrist, face visible. Metal/glass reflection matches lighting.`,
}
