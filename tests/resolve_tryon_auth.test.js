import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockIsDemoMode = vi.fn()
const mockForceRefreshToken = vi.fn()
const mockIsGuestMode = vi.fn()

vi.mock('../background/auth_state_manager.js', () => ({
  isDemoMode: mockIsDemoMode,
  getAuthToken: vi.fn(async () => null),
  forceRefreshToken: mockForceRefreshToken,
  backupSessionForLongOp: vi.fn(async () => {}),
}))

vi.mock('../background/ENVIRONMENT_CONFIG.js', () => ({
  DEMO_MODE_OVERRIDE: false,
  demoState: {
    gemsBalance: 50,
    wardrobe: [],
    outfits: [],
    modelImage: null,
    recentClothing: [],
    userModels: [],
    defaultModelId: null,
  },
}))

vi.mock('../background/user_model_manager.js', () => ({
  handleAddUserModel: vi.fn(async () => ({ success: true })),
}))

vi.mock('../background/recent_clothing_manager.js', () => ({
  handleSaveRecentClothing: vi.fn(async () => ({ success: true })),
}))

vi.mock('../background/auth_handlers.js', () => ({
  isGuestMode: mockIsGuestMode,
}))

vi.mock('../background/debug_logger.js', () => ({
  log: vi.fn(),
}))

const { supabase } = await import('../extension/config.js')
const { resolveTryOnAuth } = await import('../background/resolve_tryon_auth.js')

describe('resolveTryOnAuth', () => {
  beforeEach(() => {
    resetMockStorage()
    vi.clearAllMocks()

    mockIsDemoMode.mockResolvedValue(true)
    mockIsGuestMode.mockResolvedValue(false)
    mockForceRefreshToken.mockResolvedValue(null)
    supabase.auth.getSession.mockResolvedValue({
      data: { session: null },
      error: null,
    })
  })

  it('throws AUTH_REQUIRED when auth is missing instead of silently returning a demo result', async () => {
    await expect(resolveTryOnAuth({
      quality: 'standard',
      clothing_image: 'https://img.test/shirt.jpg',
    })).rejects.toMatchObject({
      errorCode: 'AUTH_REQUIRED',
    })
  })

  it('still returns a demo response for explicit guest mode', async () => {
    mockIsGuestMode.mockResolvedValue(true)

    const result = await resolveTryOnAuth({
      quality: 'standard',
      clothing_image: 'https://img.test/shirt.jpg',
    })

    expect(result.demoResponse).toMatchObject({
      success: true,
      provider_used: 'guest-demo',
    })
  })
})
