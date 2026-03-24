/**
 * File: prompt_engine/prompts/core_templates.ts
 * Purpose: 4 Core Templates — chọn 1 theo Smart Router
 */

export const CORE_TEMPLATES: Record<string, string> = {

    CORE_SINGLE_ITEM: `TASK SPECIFICS — SINGLE ITEM EDIT:
You are EDITING IMAGE_B (the FIRST image — the person's photo).
Replace ONE clothing item on this person with the garment from IMAGE_A (the SECOND image).

Item to apply: {item_description}
Category: {item_type}

WHAT TO EDIT in IMAGE_B:
  • ONLY replace the person's current {body_area} clothing with the new item from IMAGE_A.

WHAT TO KEEP UNTOUCHED in IMAGE_B:
  • ALL other clothing the person is currently wearing.
  • ALL accessories.
  • Hair, face, body, background — everything else stays pixel-identical to IMAGE_B.`,

    CORE_FULL_OUTFIT: `TASK SPECIFICS — FULL OUTFIT EDIT:
EDIT IMAGE_B (the FIRST image). Replace the person's COMPLETE outfit with the clothing from IMAGE_A.

Items to apply (all at once):
{item_description}

REPLACE the person's ENTIRE current outfit with everything listed above.
All items must work together as a cohesive outfit:
  • Shirt tucked/untucked should match how it appears in IMAGE_A.
  • Layering order must be physically correct.
  • All items share consistent lighting and shadow direction.
  • Proportions between items are harmonious (shirt length vs. pant rise, etc).
Everything else (face, hair, body, pose, background) stays identical to IMAGE_B.`,

    CORE_ADD_LAYER: `TASK SPECIFICS — ADD LAYER ON TOP:
IMAGE_B now shows the person already wearing new base clothing (from a previous edit step).

NOW ADD this outerwear/layer ON TOP:
  • Item: {item_description}

CRITICAL:
  • The clothing already on the person (from IMAGE_B) MUST remain visible at collar, cuffs, and hemline underneath the new layer.
  • The outerwear drapes OVER the existing clothing naturally.
  • Do NOT remove or change the base clothing.`,

    CORE_ADD_ACCESSORIES: `TASK SPECIFICS — ADD ACCESSORIES:
IMAGE_B shows the person already wearing the new outfit.

NOW ADD these accessories:
{item_description}

CRITICAL:
  • Do NOT change any clothing — only add accessories.
  • Each accessory must be proportionally correct for this person.
  • Placement must follow natural anatomy and physics.`,
}

