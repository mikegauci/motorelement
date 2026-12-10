import { fal } from '@fal-ai/client'
import { getSessionUser } from '@/lib/auth/admin'
import { isAdminUser } from '@/lib/auth/roles'
import { enforceRateLimits, ipRule } from '@/lib/api/rateLimit'
import { readJsonBody } from '@/lib/api/imageInput'
import { tagGeneratedCar } from '@/lib/generation/carTags'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(request: Request) {
  const apiKey = process.env.FAL_API_KEY
  if (!apiKey) return Response.json({ tags: null })

  const parsed = await readJsonBody(request, 4 * 1024)
  if (parsed.response) return parsed.response
  const id = String((parsed.data as { generatedCarImageId?: unknown }).generatedCarImageId ?? '')
  if (!UUID_RE.test(id)) {
    return Response.json({ error: 'generatedCarImageId must be a UUID' }, { status: 400 })
  }

  const limited = await enforceRateLimits([ipRule(request, 'car-tags', 40, 10 * 60)])
  if (limited) return limited

  try {
    fal.config({ credentials: apiKey.trim() })
    const user = await getSessionUser().catch(() => null)
    const result = await tagGeneratedCar(id, isAdminUser(user))
    if (!result.found) return Response.json({ error: 'Not found' }, { status: 404 })
    return Response.json({ tags: result.tags })
  } catch (error) {
    console.error('[recommendations] failed:', error instanceof Error ? error.message : error)
    return Response.json({ tags: null })
  }
}
