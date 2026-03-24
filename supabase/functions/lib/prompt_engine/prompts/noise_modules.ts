/**
 * File: prompt_engine/prompts/noise_modules.ts
 * Purpose: 4 Noise Cleanup Modules — xử lý ảnh sản phẩm có noise
 */

export const NOISE_MODULES: Record<string, string> = {

    NOISE_CLEANUP_ECOMMERCE: `[PRODUCT IMAGE NOTE — E-COMMERCE SCREENSHOT]
The product image contains shopping app UI elements: price tags, buy buttons, ratings, discount badges, navigation bars.
INSTRUCTION: Mentally strip away ALL UI elements. Focus ONLY on the clothing item visible in the main product photo area. If any part of the garment is hidden behind a UI badge or button, infer that hidden portion based on garment symmetry and style. The garment's color is NOT affected by any colored UI overlays.`,

    NOISE_CLEANUP_SOCIAL: `[PRODUCT IMAGE NOTE — SOCIAL MEDIA SCREENSHOT]
The product image is from Instagram, TikTok, or similar. There may be: usernames, like/share icons, captions, hashtags, music labels, or story UI overlays on the image.
INSTRUCTION: Ignore ALL social media UI. The person shown in this image is NOT the user — they are just wearing the target clothing. Extract ONLY the clothing from this reference person.`,

    NOISE_CLEANUP_WATERMARK: `[PRODUCT IMAGE NOTE — WATERMARK/LOGO PRESENT]
The product image has a watermark or brand logo overlaid.
INSTRUCTION: See through the watermark to identify the garment's true color, pattern, and design underneath. Reconstruct any obscured portions based on visible areas.`,

    NOISE_CLEANUP_LIVESTREAM: `[PRODUCT IMAGE NOTE — LIVESTREAM FRAME]
This image was captured from a live shopping stream. It likely has: presenter overlay, price banners, chat bubbles, viewer count, promotional text, and generally lower image quality.
INSTRUCTION: Isolate the clothing item being showcased. If the livestream host is holding up the garment, extract the garment's appearance from what is visible. Quality may be lower — focus on key characteristics: overall shape, color, major design features.`,
}
