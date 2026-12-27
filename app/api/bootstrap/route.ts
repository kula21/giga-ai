import { requireAuth } from '@/lib/api/auth';
import { jsonError, ok } from '@/lib/api/errors';
import { getStore } from '@/lib/store';
import { configurationStatus } from '@/lib/config/env';
import { renderSignature } from '@/lib/domain/signature';

export const dynamic = 'force-dynamic';

/** One round-trip bootstrap for the workspace and settings pages. */
export async function GET(req: Request) {
  try {
    const auth = await requireAuth(req);
    const store = getStore();
    // Katalog se osvježava jednom dnevno u 05:00 (Windows task) ili ručno iz
    // Postavki. Pozadinsko auto-osvježavanje je isključeno — čitanje cijelog
    // feeda svakih sat vremena je za giga.ba bilo previše (Shopify rate limit).
    const [sessions, settings, procedures, quickReplies, scraperState, productCount] = await Promise.all([
      store.listSessions(auth.userId),
      store.getSettings(auth.userId),
      store.listProcedures(auth.userId),
      store.listQuickReplies(auth.userId),
      store.getScraperState(),
      store.countProducts(),
    ]);

    const status = configurationStatus();
    return ok({
      auth: { mode: auth.mode, email: auth.email },
      sessions,
      settings,
      procedures,
      quickReplies,
      scraper: { ...scraperState, totalProducts: productCount },
      productCount,
      config: {
        ...status,
        signatureConfigured: Boolean(renderSignature(settings.signature)),
        deliveryConfigured:
          settings.calculator.deliveryPolicy === 'rules' &&
          settings.calculator.deliveryRules.some((r) => r.enabled),
        discountRulesConfigured: settings.calculator.discountRules.some((r) => r.enabled),
        orderFormProvisional: settings.orderForm.fields.some((f) => f.provisional),
      },
    });
  } catch (err) {
    return jsonError(err);
  }
}
