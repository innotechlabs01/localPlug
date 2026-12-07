import { NextResponse } from 'next/server'
import { getDriverFromSession } from '@/lib/driver/auth'
import { getDb } from '@/lib/db'
import { getVehicleCategory } from '@/lib/payout'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const result = await getDriverFromSession()
    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status })
    }
    return NextResponse.json({ driver: result.driver })
  } catch (err) {
    console.error('[Driver Profile GET]', err)
    return NextResponse.json({ error: 'Failed' }, { status: 500 })
  }
}

export async function PUT(req: Request) {
  try {
    const result = await getDriverFromSession()
    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status })
    }

    const body = await req.json().catch(() => null)
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }
    const {
      name, phone, email, vehicle, plate, category,
      vehicle_category_id,
      languages, experience_level, photo_url, notes,
      license_number, license_expiry, bank_account,
      city, vip_compatible, emergency_contact, emergency_phone,
    } = body

    const cleanName = typeof name === 'string' ? name.trim() : ''
    const cleanVehicle = typeof vehicle === 'string' ? vehicle.trim() : ''
    const cleanPlate = typeof plate === 'string' ? plate.trim() : ''

    if (!cleanName || !cleanVehicle || !cleanPlate) {
      return NextResponse.json({ error: 'name, vehicle, plate required' }, { status: 400 })
    }

    const db = getDb()

    // The email is used as a fallback identity when resolving a driver
    // (`LOWER(email)`), so two drivers sharing one email would let one of
    // them load the other profile.
    if (typeof email === 'string' && email.trim()) {
      const conflict = await db.execute({
        sql: 'SELECT id FROM drivers WHERE LOWER(email) = LOWER(?) AND id != ? LIMIT 1',
        args: [email.trim(), result.driver.id],
      })
      if (conflict.rows.length > 0) {
        return NextResponse.json(
          { error: 'Ese email ya pertenece a otro conductor' },
          { status: 409 },
        )
      }
    }

    // Only http(s) or site-relative URLs are accepted for the photo.
    if (typeof photo_url === 'string' && photo_url.trim()) {
      const candidate = photo_url.trim()
      if (!/^https?:\/\//i.test(candidate) && !candidate.startsWith('/')) {
        return NextResponse.json({ error: 'photo_url inválida' }, { status: 400 })
      }
    }

    // If a vehicle category is selected, keep `category` (legacy dispatch filter)
    // in sync with its name so existing category-based dispatch still works.
    // When the client does not send the category (the dashboard form does not
    // expose it), the current one is preserved: nulling it would erase the
    // tariff category and change how the driver is paid.
    const current = result.driver
    let effectiveCategory = category || current.category || 'standard'
    let effectiveCategoryId: number | null = current.vehicle_category_id ?? null
    if (body.vehicle_category_id !== undefined) {
      if (body.vehicle_category_id === null || body.vehicle_category_id === '') {
        effectiveCategoryId = null
      } else {
        const catId = Number(body.vehicle_category_id)
        const cat = Number.isFinite(catId) ? await getVehicleCategory(catId) : null
        if (!cat) {
          return NextResponse.json({ error: 'vehicle_category_id not found' }, { status: 400 })
        }
        effectiveCategoryId = cat.id
        effectiveCategory = cat.name
      }
    }

    // Optional fields are updated only when the client sends them: the
    // portal has several forms (dashboard, settings) and each one sends a
    // different subset. Writing NULL for the missing ones erased the photo,
    // the admin notes, the VIP flag, the languages and the experience level.
    const optionalSets: string[] = []
    const optionalArgs: unknown[] = []
    const setIfPresent = (column: string, value: unknown, fallback: unknown) => {
      if (body[column] === undefined) return
      optionalSets.push(`${column} = ?`)
      optionalArgs.push(value ?? fallback)
    }
    setIfPresent('photo_url', photo_url, null)
    setIfPresent('notes', notes, null)
    setIfPresent('languages', languages, 'Spanish')
    setIfPresent('experience_level', experience_level, 'Standard')
    setIfPresent('vip_compatible', vip_compatible ? 1 : 0, 0)
    const optionalSql = optionalSets.length ? `, ${optionalSets.join(', ')}` : ''

    // Emergency contacts are managed by the admin (operations). The driver
    // portal has no inputs for them, so a profile save from the portal must
    // NOT wipe them: only update the fields the client actually sent.
    const emergencySets: string[] = []
    const emergencyArgs: unknown[] = []
    if (body.emergency_contact !== undefined) {
      emergencySets.push('emergency_contact = ?')
      emergencyArgs.push(emergency_contact || null)
    }
    if (body.emergency_phone !== undefined) {
      emergencySets.push('emergency_phone = ?')
      emergencyArgs.push(emergency_phone || null)
    }
    const emergencySql = emergencySets.length ? `, ${emergencySets.join(', ')}` : ''

    await db.execute({
      sql: `UPDATE drivers SET
        name = ?, phone = ?, email = ?, vehicle = ?, plate = ?, category = ?, vehicle_category_id = ?,
        license_number = ?, license_expiry = ?, bank_account = ?, city = ?
        ${optionalSql}${emergencySql},
        profile_complete = 1, updated_at = datetime('now')
        WHERE id = ?`,
      args: [
        cleanName, phone || null, email || null,
        cleanVehicle, cleanPlate, effectiveCategory, effectiveCategoryId,
        license_number || null, license_expiry || null, bank_account || null,
        city || null,
        ...optionalArgs,
        ...emergencyArgs,
        result.driver.id,
      ],
    })

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('[Driver Profile PUT]', err)
    return NextResponse.json({ error: 'Failed' }, { status: 500 })
  }
}
