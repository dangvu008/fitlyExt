/**
 * File: prompt_engine/prompts/styling_modules.ts
 * Purpose: Styling intent modules — tuck styles, item interactions, advanced styling
 * Layer: Domain
 * Domain: Outfit Matching → Styling
 *
 * Data Contract:
 * - Input:  Module key (string)
 * - Output: Prompt text (string)
 *
 * Groups:
 * - TUCK_STYLES:  3 modules — front tuck, french tuck, full tuck
 * - INTERACTIONS: 7 modules — missing item-pair interactions
 * - ADVANCED:     5 modules — rolled sleeves, pant cuff, off-shoulder, tie knot, scarf styling
 */

// =============================================
// TUCK STYLES — How top meets bottom
// =============================================

export const TUCK_STYLES: Record<string, string> = {

    TUCK_FRONT: `[STYLING — FRONT TUCK]
The top should be casually tucked into the FRONT of the pants/skirt:
• Only the CENTER FRONT portion of the shirt hem is tucked in (roughly 30% of hem width).
• SIDE and BACK portions hang loose, creating an asymmetric hemline.
• The tucked portion creates a slight, natural bunching of fabric at the waist.
• This creates a relaxed, effortlessly styled look — popular in Korean and casual fashion.
• The belt (if present) helps anchor the tucked portion.
• Do NOT make it look perfectly symmetrical — a slight casualness is intentional.
• The untucked side hems should fall at their natural length (usually mid-hip).`,

    TUCK_FRENCH: `[STYLING — FRENCH TUCK (HALF TUCK)]
The top should be gently tucked at the front center only — MORE SUBTLE than a front tuck:
• Only a SMALL portion of the front hem (about 15-20%) is lightly pushed into the waistband.
• The rest drapes naturally, almost appearing untucked.
• Creates a subtle V-line at the front, visually elongating the legs.
• The fabric should look "just barely" tucked — not firmly pressed in, like it happened naturally.
• This is DIFFERENT from front tuck: french tuck is gentler, barely noticeable, more refined.
• Works especially well with oversized or flowy tops.`,

    TUCK_FULL: `[STYLING — FULL TUCK]
The top is completely tucked into the pants/skirt all the way around:
• ALL shirt fabric is pressed into the waistband — front, sides, and back.
• Fabric gathers slightly above the belt/waistband creating a small blousing effect.
• The belt (if present) sits cleanly over the tucked fabric.
• Shirt collar and upper portion maintain structure and shape.
• Sleeves are unaffected by the tuck.
• Creates a clean, polished, defined-waist silhouette.
• Common in business casual, formal, and preppy styles.`,
}

// =============================================
// MISSING ITEM INTERACTIONS — Pairs not yet covered
// =============================================

export const INTERACTION_MODULES: Record<string, string> = {

    INTERACT_TOP_SCARF: `[INTERACTION — TOP ↔ SCARF]
How the scarf interacts with the top's neckline:
• HIGH neckline (turtleneck, crew neck, mock neck): scarf sits ON TOP of the collar, draped over the fabric.
• LOW neckline (V-neck, scoop, sweetheart): scarf fills the open neckline area, fabric drapes into the V.
• COLLARED neckline (button-down, polo): scarf drapes OVER the collar, collar tips may peek out from under.
• OPEN neckline (cardigan, unbuttoned shirt): scarf hangs inside the opening with both ends visible.
• The scarf should NEVER clip through, merge with, or replace the top's neckline fabric.`,

    INTERACT_OUTERWEAR_BAG_CROSSBODY: `[INTERACTION — OUTERWEAR ↔ CROSSBODY BAG]
When wearing a crossbody bag with outerwear:
• The bag STRAP goes OVER the outerwear (not underneath).
• The bag BODY rests at hip level, OUTSIDE the jacket/coat.
• If the jacket is buttoned/zipped: the strap creates a slight pull or impression on the fabric at the shoulder.
• The strap should be visible crossing DIAGONALLY over the chest, on top of all garment layers.
• If the outerwear has a collar or lapel: the strap passes over/under the lapel naturally.
• The bag does NOT disappear behind the jacket — it sits outside for accessibility.`,

    INTERACT_HAT_EYEWEAR: `[INTERACTION — HAT ↔ EYEWEAR]
How hats and glasses/sunglasses coexist:
• BRIMMED hat (baseball cap, bucket hat, sun hat): eyewear sits ON the face normally; brim shadow may fall on the top of the glasses frame.
• Sunglasses pushed UP onto the brim: frames rest on the brim edge, lenses point upward — common casual style.
• BEANIE/knit hat: eyewear is completely unaffected; the hat sits above the eyebrow line, glasses below.
• BACKWARDS baseball cap: sunglasses temple arms go OVER the cap's adjustable strap at the back.
• The hat NEVER pushes the glasses down or distorts the frame shape.`,

    INTERACT_OUTERWEAR_SCARF: `[INTERACTION — OUTERWEAR ↔ SCARF]
How scarf interacts with jackets/coats:
• Scarf INSIDE collar: scarf is tucked INTO the jacket collar, only the middle portion visible at the neckline. Scarf ends are hidden under the jacket front.
• Scarf OVER collar: scarf drapes OVER the coat collar and lapels, hanging down the front. Both ends are visible.
• Scarf wrapped: scarf wraps around the neck ABOVE the jacket collar, creating a bulky, warm look. The collar is partially or fully hidden.
• The scarf and collar should interact with proper occlusion — one is clearly in front of the other, never merging.`,

    INTERACT_DRESS_BELT: `[INTERACTION — DRESS ↔ BELT]
Belt worn over a dress changes the dress silhouette:
• Belt CINCHES the dress at the natural waistline (or where specified: high-waist, hip).
• ABOVE the belt: dress fabric bloases slightly, creating a gathered, fuller upper silhouette.
• BELOW the belt: dress flows naturally from the cinched point — more defined shape than without belt.
• The belt buckle is visible at center front.
• Belt width affects the look: thin belt = subtle cinch; wide belt = dramatic waist definition.
• The dress fabric should show realistic compression/bunching where the belt sits.`,

    INTERACT_WATCH_SLEEVE: `[INTERACTION — WATCH ↔ SLEEVE]
How the watch interacts with different sleeve lengths:
• SHORT sleeves (above elbow): watch is FULLY VISIBLE on the wrist, no sleeve interaction.
• LONG sleeves with VISIBLE CUFF: watch face peeks out from UNDER the cuff, or the sleeve is pushed/rolled up slightly above the watch.
• TIGHT-FIT long sleeves: sleeve fabric traces over the watch, showing its outline subtly through the fabric.
• 3/4 sleeves: watch is fully visible below the sleeve ending.
• Watch clasp is on the INNER wrist (not visible from front view in most poses).
• The watch should NOT push the sleeve fabric up unrealistically — the sleeve merely accommodates it.`,

    INTERACT_TOP_BELT: `[INTERACTION — TOP ↔ BELT (DETAILED)]
How belt interacts with the top worn above it:
• FULLY TUCKED top: belt sits cleanly on the waistband OVER the tucked fabric. Slight fabric bunching visible above the belt.
• FRONT TUCKED top: belt is visible at the front where the top is tucked, but hidden by the loose side/back fabric.
• UNTUCKED top: belt is completely HIDDEN beneath the top's hem, invisible from outside. Only the belt affects how pants sit.
• CROP TOP: belt is fully visible below the crop top's hemline, no overlap.
• The belt should create a slight indentation or shadow line where it meets the top's fabric.`,
}

// =============================================
// ADVANCED STYLING — User-triggered styling effects
// =============================================

export const ADVANCED_STYLING: Record<string, string> = {

    STYLE_ROLLED_SLEEVES: `[STYLING — ROLLED SLEEVES]
The sleeves should be rolled up:
• SINGLE CUFF: one fold, about 3-4cm, showing the inner cuff layer.
• DOUBLE CUFF: two folds, reaching mid-forearm, creating a clean band.
• PUSH-UP: sleeve pushed up to just below the elbow, fabric bunches and wrinkles naturally.
• The rolled portion should match the sleeve's inner fabric (may show contrasting lining).
• Both sleeves should be rolled to the same height unless intentionally asymmetric.
• Rolled cuffs create slight fabric thickness at the roll point.`,

    STYLE_PANT_CUFF: `[STYLING — PANT CUFF / HEM ROLL]
The pant hems should be cuffed:
• SINGLE CUFF: one fold, about 3-5cm, creating a clean hem band.
• DOUBLE CUFF: two folds, about 5-7cm total, showing slightly more ankle.
• PIN ROLL: fabric twisted inward then rolled, creating a tighter, tapered cuff.
• Cuffs should be EQUAL on both legs.
• Cuffing shows more ankle/shoe and changes the pant-shoe interaction.
• The cuff creates visible fabric thickness at the hem.`,

    STYLE_OFF_SHOULDER: `[STYLING — OFF-SHOULDER WEAR]
One or both shoulders of the top are pulled down to expose the shoulder:
• ONE SHOULDER: the top's neckline is pulled to one side, exposing one shoulder completely. The other shoulder has normal fabric coverage.
• BOTH SHOULDERS: the neckline drops below both shoulders, typically creating a bandeau-like look across the chest.
• The exposed skin should match the person's skin tone and lighting.
• The stretched/pulled fabric should show natural tension — the neckline is wider than designed.
• A strap (bra strap, tank strap) may be visible on the exposed shoulder for realism.`,

    STYLE_TIE_KNOT: `[STYLING — TIE/KNOT AT WAIST]
The bottom of the shirt/top is tied in a knot at the waist:
• The fabric is gathered and knotted at the CENTER FRONT of the waist.
• This creates a crop effect — bare midriff/skin is visible between the knot and the pants/skirt waistband.
• The knot itself has visible twisted/bunched fabric.
• The back of the shirt hangs at its natural length (only the front is cropped by the knot).
• Skin at the midriff should match the person's skin tone.
• Works best with oversized shirts, button-downs, and tees.`,

    STYLE_SCARF_AS_TOP: `[STYLING — SCARF WORN AS TOP/BELT]
The scarf is used as a garment, not an accessory:
• AS CROP TOP: scarf is wrapped and tied around the chest, creating a bandeau-style top. Bare shoulders and midriff visible. The knot is typically at the back or side.
• AS BELT: scarf is tied around the waist over pants/skirt, creating a fabric belt. The ends hang down at one side or both.
• AS HEADBAND: scarf is folded narrow and tied around the head, with a knot at the top or side.
• The scarf's pattern and color should be preserved exactly in its new role.`,
}
