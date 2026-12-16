import { requireAuth } from '@/lib/api/auth';
import { ApiError, jsonError, ok } from '@/lib/api/errors';
import { setAvailabilitySchema } from '@/lib/api/schemas';
import { invalidateProductGrid } from '@/lib/api/productGridCache';
import { getStore } from '@/lib/store';

export const dynamic = 'force-dynamic';

/**
 * Ručno stanje dostupnosti (R52). Agent postavlja "dostupno"/"nedostupno" i to
 * stanje vrijedi dok se ne učitaju novi podaci sa giga.ba — uvoz ili dnevna
 * sinhronizacija brišu sva ručna stanja i vraćaju sajtovo.
 *
 * Override se primjenjuje samo pri čitanju; nikad se ne upisuje u giga_products.
 */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAuth(req);
    const { id } = await params;
    const store = getStore();
    const product = await store.getProduct(id);
    if (!product) throw new ApiError(404, 'Proizvod nije pronađen u katalogu.', 'product_not_found');

    const body = setAvailabilitySchema.parse(await req.json());
    const override = await store.saveAvailabilityOverride(id, body.status, auth.userId);
    await store.logAudit({
      id: crypto.randomUUID(),
      userId: auth.userId,
      action: 'product.availability.override',
      entity: 'product',
      entityId: id,
      detail: `stanje: ${body.status}`,
      at: override.updatedAt,
    });
    invalidateProductGrid();
    return ok({ override, product: await store.getProduct(id) });
  } catch (err) {
    return jsonError(err);
  }
}

/** Poništava ručno stanje — proizvod pokazuje ono što piše u katalogu (giga.ba). */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAuth(req);
    const { id } = await params;
    const store = getStore();
    const product = await store.getProduct(id);
    if (!product) throw new ApiError(404, 'Proizvod nije pronađen u katalogu.', 'product_not_found');

    await store.clearAvailabilityOverride(id);
    await store.logAudit({
      id: crypto.randomUUID(),
      userId: auth.userId,
      action: 'product.availability.clear',
      entity: 'product',
      entityId: id,
      detail: 'ručno stanje poništeno',
      at: new Date().toISOString(),
    });
    invalidateProductGrid();
    return ok({ override: null, product: await store.getProduct(id) });
  } catch (err) {
    return jsonError(err);
  }
}
