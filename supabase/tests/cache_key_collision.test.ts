// @ts-nocheck — Deno runtime file with remote imports
/**
 * File: cache_key_collision.test.ts
 * Purpose: Guard against false cache hits in process-tryon cache key generation
 */

import {
  assertEquals,
  assertNotEquals,
} from "https://deno.land/std@0.208.0/assert/mod.ts";

import { generateCacheKey } from "../functions/lib/input_processor.ts";

Deno.test("generateCacheKey stays stable for identical inputs", async () => {
  const model = "data:image/png;base64," + "M".repeat(900);
  const clothing = "data:image/png;base64," + "C".repeat(900);

  const keyA = await generateCacheKey(model, [clothing], "standard:copy_outfit");
  const keyB = await generateCacheKey(model, [clothing], "standard:copy_outfit");

  assertEquals(keyA, keyB);
});

Deno.test("generateCacheKey changes when only the tail of a long image payload changes", async () => {
  const model = "data:image/png;base64," + "M".repeat(900);
  const sharedPrefix = "data:image/png;base64," + "A".repeat(700);
  const clothingA = sharedPrefix + "TAIL_ONE";
  const clothingB = sharedPrefix + "TAIL_TWO";

  const keyA = await generateCacheKey(model, [clothingA], "standard:copy_outfit");
  const keyB = await generateCacheKey(model, [clothingB], "standard:copy_outfit");

  assertNotEquals(
    keyA,
    keyB,
    "Khong duoc cache-hit khi hai anh chi giong 700 ky tu dau"
  );
});
