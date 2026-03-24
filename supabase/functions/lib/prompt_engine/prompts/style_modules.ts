/**
 * File: prompt_engine/prompts/style_modules.ts
 * Purpose: Style intent modules — phong cách phối đồ tổng thể
 * Layer: Domain
 * Domain: Outfit Matching → Style Intent
 *
 * Data Contract:
 * - Input:  Module key (string)
 * - Output: Prompt text (string)
 *
 * Groups:
 * - CORE_STYLES:  5 modules (P1) — Korean, Street, Business Casual, Formal, Minimalist
 * - NICHE_STYLES: 5 modules (P2) — Athleisure, Boho, Y2K, Preppy, Vintage
 * - CONTEXT:      4 modules (P3) — Season, Occasion, Color Harmony, Body Type
 *
 * Activation: These are OPTIONAL modules — only applied when user explicitly
 * selects a style or when AI detects strong style signals from the outfit.
 */

// =============================================
// P1 — CORE STYLE INTENTS (Top 5)
// =============================================

export const CORE_STYLES: Record<string, string> = {

    STYLE_KOREAN_CASUAL: `[OUTFIT STYLE — KOREAN CASUAL]
Overall aesthetic: Oversized, layered, subtly androgynous, effortlessly cool.
Apply these styling cues to the ENTIRE outfit:
• Tops tend to be OVERSIZED — shoulder seams drop 3-5cm past the natural shoulder line.
• Pants are WIDE-LEG or STRAIGHT-LEG, never skin-tight. High-rise preferred.
• A slight FRONT TUCK creates waist definition despite the oversized fit.
• Color palette: muted, neutral tones — beige, cream, grey, navy, black, sage, olive, dusty pink.
• Layering is KEY: cardigan over tee, long coat over hoodie, vest over button-down.
• Shoes: platform sneakers, chunky loafers, or minimalist white sneakers.
• Accessories: MINIMAL — a simple tote bag, thin gold chain, small hoop earrings.
• The final look should feel effortless and slightly oversized but NOT sloppy or ill-fitting.
• Fabric drapes loosely but still shows body movement through the clothing.`,

    STYLE_STREETWEAR: `[OUTFIT STYLE — STREETWEAR / URBAN]
Overall aesthetic: Bold, expressive, logo-driven, relaxed and confident.
Apply these styling cues to the ENTIRE outfit:
• Graphic tees and hoodies with VISIBLE prints, logos, or statement text.
• BAGGY/CARGO pants, oversized jeans, or track pants — relaxed fit always.
• Chunky sneakers or statement shoes (high-tops, platform, colorful).
• Crossbody bag or fanny pack worn diagonally across the chest.
• Accessories: snapback/dad hat, chain necklace, rings, oversized watch.
• Layering: oversized flannel or denim jacket over hoodie is a classic combo.
• Colors: can be BOLD (red, orange, purple, neon accents) OR muted (earth tones, monochrome).
• NOTHING should look "neat" or "office-ready" — this is intentionally relaxed.
• All items UNTUCKED. Sizing runs large. Belt loops visible, belt sags slightly.
• Streetwear is about SELF-EXPRESSION — each piece is a deliberate choice.`,

    STYLE_BUSINESS_CASUAL: `[OUTFIT STYLE — BUSINESS CASUAL]
Overall aesthetic: Polished but not stiff, professional but approachable.
Apply these styling cues to the ENTIRE outfit:
• Button-down shirt (oxford, poplin) — FULLY TUCKED into pants, collar crisp.
• Tailored/slim-fit chinos, dress pants, or dark unworn jeans — no distressing.
• Leather belt ALWAYS visible, buckle simple and centered, color matches shoes.
• Shoes: loafers, oxford shoes, clean minimal sneakers, or ankle boots.
• Optional outer layer: structured blazer or fine-knit cardigan.
• Color palette: CONSERVATIVE — navy, charcoal, white, light blue, khaki, burgundy.
• Minimal accessories: simple watch, thin leather bracelet at most.
• Everything should look PRESSED and well-fitted — not oversized, not tight.
• Fit guideline: shirt follows body contour without pulling at buttons.
• Pant break: slight break over shoe (quarter break), no pooling.`,

    STYLE_FORMAL: `[OUTFIT STYLE — FORMAL / DRESS CODE]
Overall aesthetic: Sharp, structured, commanding, attention to precision.
Apply these styling cues to the ENTIRE outfit:
• Suit jacket or structured blazer — shoulder seams at natural shoulder point, no pulling.
• Dress shirt FULLY TUCKED with collar spread neatly over/under lapels.
• Tie (if present): knot tight and centered at collar, tie tip reaches belt buckle.
• Dress pants with CRISP CENTER CREASE down each leg.
• Leather dress shoes (oxford, derby, monk strap) — immaculately clean.
• Belt MATCHES shoe color and leather type (brown with brown, black with black).
• Pocket square (optional): neatly folded, peeking 1-2cm from breast pocket.
• Cufflinks (optional): visible at shirt cuffs extending 1cm past jacket sleeve.
• Watch visible at left wrist under shirt cuff.
• ZERO wrinkles. Fit is PRECISE — not baggy, not skin-tight.
• The person should look like they dressed with intention for an important occasion.`,

    STYLE_MINIMALIST: `[OUTFIT STYLE — MINIMALIST]
Overall aesthetic: Clean, intentional, "less is more", quiet confidence.
Apply these styling cues to the ENTIRE outfit:
• Maximum 2-3 colors in the ENTIRE outfit — prefer monochrome or neutral palettes.
• ZERO graphic prints, logos, bold patterns, or visual noise.
• Fit is relaxed but INTENTIONAL — not oversized, not tight, just perfectly measured.
• NO accessories unless absolutely essential (one simple watch OR one thin chain, never both).
• Fabrics should LOOK high-quality: smooth cotton, fine merino knit, clean denim, structured linen.
• Shoes: clean white sneakers, black leather boots, or simple sandals — no embellishments.
• If layering: use the SAME COLOR FAMILY (navy on navy, grey on grey, tonal variations).
• The outfit should feel "invisible" — noticed for its QUALITY, not its loudness.
• Seams are clean, construction is precise, proportions are balanced.
• Think Scandinavian design philosophy applied to clothing.`,
}

// =============================================
// P2 — NICHE STYLE INTENTS (Additional 5)
// =============================================

export const NICHE_STYLES: Record<string, string> = {

    STYLE_ATHLEISURE: `[OUTFIT STYLE — ATHLEISURE]
Overall aesthetic: Sporty-meets-casual, functional but fashionable.
Apply these styling cues to the ENTIRE outfit:
• Sport-inspired pieces worn in everyday context — leggings/joggers with a casual top.
• Fabrics should look STRETCHY, performance-like: jersey, nylon, spandex blends.
• Body-hugging fit on bottoms (leggings, bike shorts), relaxed on top (oversized hoodie, crop sweatshirt).
• Sneakers are the ONLY acceptable footwear — clean, modern athletic styles.
• Accessories: sporty watch, minimal jewelry, baseball cap, gym bag or backpack.
• Colors: black base with accent colors, or full monochrome athletic look.
• NO formal elements — no blazers, no dress shoes, no ties.
• The outfit should look like you could plausibly exercise in it but chose to go get coffee instead.`,

    STYLE_BOHO: `[OUTFIT STYLE — BOHEMIAN / BOHO]
Overall aesthetic: Free-spirited, earthy, flowing, artisan-inspired.
Apply these styling cues to the ENTIRE outfit:
• Flowing fabrics: chiffon, cotton, linen — garments move with air and body.
• MAXI-length skirts/dresses or wide-leg pants with natural drape.
• LAYERED jewelry: multiple necklaces of different lengths, stacked bracelets, dangling earrings.
• Earth tones and warm colors: terracotta, mustard, cream, sage, burnt orange, brown.
• Prints: floral, paisley, ethnic/tribal, tie-dye — mixing prints is acceptable.
• Footwear: leather sandals, ankle boots, or barefoot.
• Hair accessories: headband, scarf tied in hair, flower crown.
• Textures: visible crochet, embroidery, fringe, tassels, macramé elements.
• The outfit should feel like it was collected from travels, not bought as a set.`,

    STYLE_Y2K: `[OUTFIT STYLE — Y2K / RETRO 2000s]
Overall aesthetic: Nostalgic early-2000s, playful, expressive, "Paris Hilton meets Destiny's Child".
Apply these styling cues to the ENTIRE outfit:
• CROP TOPS — showing midriff is essential to the look.
• LOW-RISE jeans, mini skirts, or low-rise cargo pants.
• Platform shoes or chunky sneakers — height is dramatic.
• Accessories: butterfly clips, tiny sunglasses, choker necklaces, small handbags.
• Colors: BOLD and PLAYFUL — hot pink, baby blue, lilac, lime green, metallic silver.
• Fabrics: denim, velour, satin, metallic — shiny and eye-catching.
• Layering: tiny cardigan over tiny tank top, belt over everything.
• The look is MAXIMALIST — more is more.
• Exposed skin at midriff, lower back, shoulders — the silhouette shows the body.`,

    STYLE_PREPPY: `[OUTFIT STYLE — PREPPY / IVY LEAGUE]
Overall aesthetic: Polished, academic, traditional with a youthful twist.
Apply these styling cues to the ENTIRE outfit:
• Polo shirts, oxford button-downs, cable-knit sweaters, or sweater vests.
• Chinos, pleated trousers, or plaid/tartan skirts.
• Loafers (penny or tassel), boat shoes, or clean white sneakers.
• Layering: sweater OVER collared shirt (collar popping out), vest over button-down.
• Color palette: navy, white, green, burgundy, khaki, with occasional stripes or plaid.
• Accessories: simple watch, pearl earrings, ribbon headband, structured tote bag.
• Everything fits NEATLY — nothing oversized, nothing too tight.
• Shirts are ALWAYS fully tucked in with a belt visible.
• The look says "country club" or "university campus" — clean and traditional.`,

    STYLE_VINTAGE: `[OUTFIT STYLE — VINTAGE / RETRO]
Overall aesthetic: Timeless, era-specific, curated secondhand look.
Apply these styling cues to the ENTIRE outfit:
• High-waist wide-leg pants or A-line midi skirts — classic silhouettes.
• Tucked blouses, fitted cardigans, or retro-print button-downs.
• Footwear: Mary Janes, oxford shoes, kitten heels, or pointed-toe boots.
• Accessories: cat-eye sunglasses, silk scarves, structured leather bags, brooches.
• Color palette: warm, muted tones — mustard, rust, forest green, cream, brown, wine.
• Patterns: polka dots, gingham, plaid, vintage florals — classic, not trendy.
• Fit is structured and defined — waist is emphasized, shoulders are natural.
• Each piece should look like it could belong to a specific decade (50s-80s).
• The overall impression: elegant, put-together, intentionally curated.`,
}

// =============================================
// P3 — CONTEXT MODULES (Situational)
// =============================================

export const CONTEXT_MODULES: Record<string, string> = {

    CONTEXT_SEASON_SUMMER: `[CONTEXT — SUMMER / HOT WEATHER]
Adjust outfit presentation for warm weather:
• Fabrics should appear LIGHTWEIGHT: thin cotton, linen, chiffon — visible breathability.
• Colors trend BRIGHTER and LIGHTER: white, pastels, tropical prints.
• Less layering — single layers preferred, minimal coverage.
• Skin exposure is natural and expected: bare arms, legs above knee, open necklines.
• Shoes: sandals, espadrilles, light sneakers — no heavy boots.
• Sunglasses are a natural addition, not contradictory.
• No heavy outerwear — light kimono or unbuttoned shirts only.`,

    CONTEXT_SEASON_WINTER: `[CONTEXT — WINTER / COLD WEATHER]
Adjust outfit presentation for cold weather:
• Fabrics should appear HEAVY and WARM: wool, cashmere, thick knits, down-filled.
• Colors trend DARKER and RICHER: black, navy, burgundy, forest green, charcoal.
• LAYERING is expected: thermal base + shirt + sweater + coat.
• Minimal skin exposure: long sleeves, full-length pants, high necklines.
• Scarves, beanies, and gloves are natural additions.
• Shoes: boots (ankle, knee-high, Chelsea) — no sandals or open-toe.
• Outerwear should look substantial — puffer jackets, wool coats, parkas.`,

    CONTEXT_COLOR_HARMONY: `[CONTEXT — COLOR COORDINATION]
Ensure the outfit's colors work harmoniously together:
• MONOCHROME: all items in the same color family (different shades/tints acceptable).
• COMPLEMENTARY: opposite colors on the color wheel (blue-orange, red-green) — use ONE as dominant.
• ANALOGOUS: adjacent colors on the wheel (blue-green-teal) — creates harmonious, easy look.
• NEUTRAL BASE + ACCENT: mostly neutral items (black, white, grey, beige) with ONE accent color.
• RULES: Maximum 3-4 distinct colors in one outfit. Metals (belt, jewelry) should match.
• If items clash visually, SLIGHTLY adjust saturation/brightness to harmonize WITHOUT changing the core color.`,

    CONTEXT_OCCASION_DATE: `[CONTEXT — DATE NIGHT / EVENING OUT]
Style the outfit for an evening/date context:
• Slightly more elevated than daytime — think "best version of casual" or "dressed up but not formal".
• Dark or rich colors preferred: black, navy, burgundy, emerald, deep plum.
• Fabrics with subtle sheen: silk, satin, velvet — more luxurious than daytime fabrics.
• Fit is more FITTED than casual — shows body shape intentionally.
• Accessories are more deliberate: statement earrings, a nice watch, a clutch bag.
• Shoes: heels, clean loafers, or polished boots — no athletic shoes.
• Hair and makeup in the person's photo should look elevated (don't change them, but the outfit should MATCH that level).`,
}
