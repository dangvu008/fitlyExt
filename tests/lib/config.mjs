/**
 * File: tests/lib/config.mjs
 * Purpose: Shared configuration constants for E2E try-on tests
 * Layer: Testing Infrastructure
 */

import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

export const SUPABASE_URL = 'https://lluidqwmyxuonvmcansp.supabase.co'
export const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxsdWlkcXdteXh1b252bWNhbnNwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njg5ODkxNjMsImV4cCI6MjA4NDU2NTE2M30.mXg9_pJ4igSn4LeVwcvT4tlEMoRFY54nSdNbEnzp734'

// Directories
export const TESTS_DIR = resolve(__dirname, '..')
export const ASSETS_DIR = resolve(TESTS_DIR, 'test_assets')
export const RESULTS_DIR = resolve(TESTS_DIR, 'visual_results')
export const SUITES_DIR = resolve(TESTS_DIR, 'suites')

// Rate limit protection
export const DEFAULT_DELAY_MS = 15000
