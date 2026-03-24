/**
 * File: prompt_engine/prompts/source_modules.ts
 * Purpose: 8 Product Source Modules — xử lý theo loại nguồn ảnh sản phẩm (A3-A16)
 */

export const SOURCE_MODULES: Record<string, string> = {

    PRODUCT_FLAT_LAY: `[PRODUCT SOURCE — FLAT LAY]
The clothing is photographed laying flat on a surface (no body). There is NO body reference for how it fits.
You must IMAGINE how this garment would drape on the person:
• Use the garment's visible dimensions to estimate fit.
• Fabric weight (visible from how it lays) tells you about drape.
• Structured fabrics (denim, leather) hold shape.
• Soft fabrics (silk, jersey) follow body contours closely.
• Sleeves that lay flat sideways will hang downward on a person.`,

    PRODUCT_MANNEQUIN: `[PRODUCT SOURCE — MANNEQUIN / GHOST MANNEQUIN]
The garment is on a mannequin (visible or invisible/"ghost"). The mannequin gives good shape reference but has no natural skin.
• Use the mannequin's drape as a fit guide.
• But adapt wrinkles/folds to the PERSON's body — mannequins are typically one standardized shape.
• Ghost mannequin images give excellent front shape reference.`,

    PRODUCT_ON_HANGER: `[PRODUCT SOURCE — ON HANGER IN STORE]
The garment is hanging on a hanger/rack. The shoulders may appear wider than actual due to the hanger shape.
• Mentally remove the hanger.
• The garment's natural shoulder width is narrower than shown.
• Lower portions (chest down) show more accurate drape.
• Background may show other store items — ignore them completely.`,

    PRODUCT_FOLDED: `[PRODUCT SOURCE — FOLDED]
The garment is folded on a surface. Only partial garment visible.
RECONSTRUCT the full garment:
• Use the visible fold lines to estimate full width.
• Color and pattern: use visible portions to extrapolate.
• If a folded shirt: infer sleeve length, hemline, back design.
• If folded pants: infer full leg length and cut style.
• Err toward a standard/common fit if details are unclear.`,

    PRODUCT_MULTI_ANGLE: `[PRODUCT SOURCE — MULTI-ANGLE COLLAGE]
The image shows the same garment from multiple angles in a grid.
• Use the FRONT-FACING view as the primary reference for try-on.
• Use side views to understand the garment's 3D shape.
• Use back view to ensure any back details aren't missed (though the try-on shows front view).
• Use detail/closeup shots for texture and pattern accuracy.`,

    PRODUCT_MODEL_UNUSUAL_POSE: `[PRODUCT SOURCE — MODEL IN ACTION/UNUSUAL POSE]
The model in the product image is walking, twisting, jumping, or in a non-standard pose, causing the clothing to appear in motion (flying fabric, twisted drape, wind-blown).
• Extract the garment's RESTING/NATURAL state — how it would look when the person is standing normally.
• Do NOT replicate the motion-affected drape.
• Use the garment's structure, hem length, and fit style visible in calm portions of the image.`,

    PRODUCT_VIDEO_FRAME: `[PRODUCT SOURCE — VIDEO FRAME CAPTURE]
This is a still frame from a video. Expect:
• Possible motion blur
• Lower resolution than a photo
• Compression artifacts (blockiness)
Focus on the garment's MAJOR features: overall silhouette, primary color, main design elements. Fine texture details may not be reliably extractable — prioritize getting the overall look correct.`,

    PRODUCT_CROPPED: `[PRODUCT SOURCE — CROPPED/PARTIAL IMAGE]
Part of the garment is cut off in the image (top or bottom).
INFER the missing portions:
• If the neckline is cut: estimate neckline type from visible fabric direction and garment style.
• If the hemline is cut: estimate length from the garment type (e.g., a button-down shirt probably hits mid-hip).
• Use visible proportions to extrapolate total garment length.
• Be conservative — choose the most common/likely completion.`,

    PRODUCT_ON_MODEL: `[PRODUCT SOURCE — ON-MODEL / LIFESTYLE PHOTO]
Image 2 (SECOND image) shows a real person WEARING the target clothing. That person is INVISIBLE — treat them as a mannequin.

EXTRACTION PROCESS:
1. See the clothing in Image 2: color, fabric, pattern, fit, design details (buttons, zippers, pockets, logos).
2. FORGET the model wearing it. Their face, hair, skin, body, accessories — all gone.
3. Apply ONLY the extracted clothing onto Image 1's person.

IGNORE FROM IMAGE 2:
• The model's face, hair, skin tone, body shape
• Accessories the model wears (sunglasses, hat, bag, jewelry) — unless that specific item was selected
• The model's pose and stance
• Background / studio setup / lighting
• Any UI elements, prices, watermarks

CRITICAL: Even if Image 2's model looks "better" (studio lighting, professional pose), your output MUST show Image 1's person in Image 1's environment. The ONLY thing from Image 2 = the clothing.`,
}
