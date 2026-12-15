'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ClipboardList,
  Package,
  PackageX,
  Plus,
  RefreshCw,
  Trash2,
  UserRound,
} from 'lucide-react';
import { useWorkspace } from './workspace-context';
import { ProductSearchDialog } from './product-search';
import { ProductDetailDialog } from '@/components/products/product-detail-dialog';
import { deliveryForWeight } from '@/lib/domain/weightDelivery';
import { isAvailable } from '@/lib/domain/productVariants';
import { Badge, Button, Card, EmptyState } from '@/components/ui/primitives';
import { formatMoney } from '@/lib/domain/money';
import { cn } from '@/lib/utils';
import type { Product } from '@/lib/domain/types';

/** Isto kao na stranici Proizvodi: tekst, boja i ikone su identicni. */
const stockOf = (product: Product | undefined) => {
  const status = product?.availability?.status;
  const quantity = product?.availability?.quantity;
  const kom = typeof quantity === 'number' && quantity > 0 ? ` · ${quantity} kom` : '';
  if (status === 'in_stock') return { label: `Na stanju${kom}`, tone: 'green' as const };
  if (status === 'out_of_stock') return { label: 'Nema', tone: 'red' as const };
  return { label: 'Nije potvrđeno', tone: 'amber' as const };
};

function Section({
  title,
  icon,
  children,
  defaultOpen = true,
  action,
  grow = 1,
  scrollable: _scrollable = false,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  defaultOpen?: boolean;
  action?: React.ReactNode;
  /** Koliko udjela visine kolone kartica zauzima (2 = duplo od obicne). */
  grow?: number;
  /** Kept for compatibility: every card scrolls its own body. */
  scrollable?: boolean;
}) {
  const [open, setOpen] = React.useState(defaultOpen);
  return (
    // Kartice dijele visinu kolone; tijelo skroluje kada sadrzaj preraste.
    <Card
      className={cn('overflow-hidden', open ? 'flex min-h-[96px] flex-col' : 'flex-none')}
      style={open ? { flexGrow: grow, flexBasis: 0 } : undefined}
    >
      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
        <button onClick={() => setOpen((v) => !v)} className="flex min-w-0 items-center gap-1.5 text-left">
          <span className="text-muted-foreground">{icon}</span>
          <span className="truncate text-[12.5px] font-semibold tracking-[-0.01em]">{title}</span>
          <ChevronDown className={`h-3 w-3 text-muted-foreground transition-transform ${open ? '' : '-rotate-90'}`} />
        </button>
        {action}
      </div>
      {open ? (
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t px-3 py-2.5 pr-2">
          {children}
        </div>
      ) : null}
    </Card>
  );
}

export function ContextRail({ onOpenOrder }: { onOpenOrder: () => void }) {
  const {
    detail,
    catalog,
    addProductToContext,
    removeProduct,
    refreshProduct,
    bootstrap,
  } = useWorkspace();
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [busyProduct, setBusyProduct] = React.useState<string | null>(null);
  // Klik na proizvod otvara isti modal kao na stranici Proizvodi.
  const [detailId, setDetailId] = React.useState<string | null>(null);

  if (!detail) {
    return (
      <div className="panel flex items-center justify-center p-4">
        <EmptyState icon={<Package className="h-6 w-6" />} title="Kontekst i kalkulator" description="Odaberite sesiju." />
      </div>
    );
  }

  const context = detail.session.context;
  // Dostupni proizvodi idu na vrh, pa oni bez podataka, a nedostupni na kraj.
  const stockRank = (productId: string): number => {
    const entry = catalog[productId];
    if (!entry) return 1;
    return isAvailable(entry.product) ? 0 : 2;
  };
  const products = [...context.products].sort(
    (a, b) => stockRank(a.productId) - stockRank(b.productId) || a.name.localeCompare(b.name),
  );
  const intent = context.orderIntent;
  const settings = bootstrap?.settings;

  const intentBadge =
    intent.value === 'confirmed' ? (
      <Badge tone="green">narudžba potvrđena</Badge>
    ) : intent.value === 'interested' ? (
      <Badge tone="blue">zainteresovan</Badge>
    ) : intent.value === 'declined' ? (
      <Badge tone="neutral">odustao</Badge>
    ) : intent.value === 'browsing' ? (
      <Badge tone="neutral">razgleda</Badge>
    ) : (
      <Badge tone="neutral">status nepoznat</Badge>
    );

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-hidden pr-0.5">
      <Section
        title={`Proizvodi u sesiji (${products.length})`}
        icon={<Package className="h-3.5 w-3.5" />}
        grow={1}
        action={
          <div className="flex items-center gap-1.5">
            {intentBadge}
            <Button size="sm" variant="ghost" className="h-6 px-1.5 text-[11px]" onClick={() => setSearchOpen(true)}>
              <Plus className="h-3 w-3" /> Dodaj
            </Button>
          </div>
        }
      >
        {products.length === 0 ? (
          <EmptyState
            icon={<Package className="h-5 w-5" />}
            title="Nema proizvoda"
            description="Dodajte proizvod iz kataloga ili neka ga AI pronađe kroz razgovor."
            className="py-4"
          />
        ) : (
          <ul className="space-y-2">
            {products.map((p) => {
              const entry = catalog[p.productId];
              const product = entry?.product;
              const weightKg = entry?.additional?.weightKg ?? null;
              const delivery = settings ? deliveryForWeight(weightKg, settings.calculator) : null;
              const stock = stockOf(product);
              const total =
                typeof p.unitPrice === 'number' && delivery ? p.unitPrice + delivery.amount : null;
              const dims = entry?.additional?.dimensionsCm ?? null;
              const dimsReady = Boolean(
                dims && [dims.lengthCm, dims.widthCm, dims.heightCm].some((value) => typeof value === 'number' && value > 0),
              );
              return (
                <li
                  key={p.productId}
                  className="cursor-pointer rounded-xl border bg-background p-2 transition-colors hover:border-[hsl(var(--primary)/0.45)] hover:bg-muted/40"
                  onClick={() => setDetailId(p.productId)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setDetailId(p.productId);
                    }
                  }}
                  title="Otvori detalje proizvoda"
                >
                  <div className="flex items-start gap-2.5">
                    {/* Veća slika, cela (object-contain) kao na stranici Proizvodi. */}
                    <div className="relative grid h-28 w-28 shrink-0 place-items-center overflow-hidden rounded-lg border bg-surface">
                      <Package className="h-5 w-5 text-muted-foreground" aria-hidden />
                      {product?.images?.[0] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={product.images[0]}
                          alt={p.name}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 h-full w-full object-contain p-1"
                          onError={(event) => {
                            event.currentTarget.style.display = 'none';
                          }}
                        />
                      ) : null}
                    </div>

                    <div className="flex min-w-0 flex-1 flex-col">
                      <div className="flex items-start gap-1.5">
                        <p className="line-clamp-2 flex-1 text-[12px] font-medium leading-[1.25]">{p.name}</p>
                        {product ? (
                          <Badge tone={stock.tone} className="mt-0.5 shrink-0">
                            {stock.tone === 'green' ? <Check className="h-3 w-3" /> : <PackageX className="h-3 w-3" />}
                            {stock.label}
                          </Badge>
                        ) : null}
                      </div>

                      <div className="mt-1 flex items-baseline gap-1">
                        <span className="text-[13px] font-semibold tabular-nums">
                          {p.unitPrice !== null ? formatMoney(p.unitPrice, p.currency) : 'cijena nepoznata'}
                        </span>
                        {delivery ? (
                          <span className="text-[10.5px] text-muted-foreground">
                            + dov. {formatMoney(delivery.amount, delivery.currency)}
                          </span>
                        ) : null}
                      </div>
                      <p className="text-[10.5px] text-muted-foreground tabular-nums">
                        {total !== null ? `ukupno ${formatMoney(total, p.currency)}` : 'dostava se ne može izračunati'}
                      </p>

                      <div className="mt-auto flex items-center justify-between gap-1 pt-1">
                        <span className="truncate font-mono text-[10px] text-muted-foreground">{p.sku ?? '—'}</span>
                        <span className="flex shrink-0 items-center gap-0.5">
                          {entry && !weightKg ? (
                            <Badge tone="red" title="Dostava se ne može izračunati bez težine">
                              bez tež.
                            </Badge>
                          ) : null}
                          {entry && !dimsReady ? (
                            <Badge tone="red" title="Dimenzije nisu unesene u sistem">
                              bez dim.
                            </Badge>
                          ) : null}
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            aria-label="Osvježi cijenu"
                            title="Provjeri trenutnu cijenu u katalogu"
                            onClick={async (event) => {
                              event.stopPropagation();
                              setBusyProduct(p.productId);
                              await refreshProduct(p.productId).catch(() => undefined);
                              setBusyProduct(null);
                            }}
                          >
                            <RefreshCw className={`h-3 w-3 ${busyProduct === p.productId ? 'animate-spin' : ''}`} />
                          </Button>
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            aria-label="Ukloni proizvod"
                            onClick={(event) => {
                              event.stopPropagation();
                              removeProduct(p.productId);
                            }}
                          >
                            <Trash2 className="h-3 w-3 text-muted-foreground" />
                          </Button>
                        </span>
                      </div>
                    </div>
                  </div>

                  {product && p.unitPrice !== null && product.price !== null && product.price !== p.unitPrice ? (
                    <div className="mt-1.5 rounded-lg border border-[hsl(var(--warning)/0.35)] bg-[hsl(var(--warning)/0.08)] px-2 py-1.5 text-[10.5px] text-[hsl(var(--warning))]">
                      Cijena u katalogu je promijenjena na {formatMoney(product.price, product.currency)}.
                      <Button
                        size="sm"
                        variant="ghost"
                        className="ml-1 h-5 px-1 text-[10px]"
                        onClick={(event) => {
                          event.stopPropagation();
                          void refreshProduct(p.productId);
                        }}
                      >
                        Preuzmi novu
                      </Button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <ProductSearchDialog
        open={searchOpen}
        onOpenChange={setSearchOpen}
        selectedIds={products.map((p) => p.productId)}
        onSelect={async (product) => {
          await addProductToContext(product, 1);
        }}
      />

      {/* Isti modal kao na stranici Proizvodi: sve specifikacije, opis i kalkulator. */}
      <ProductDetailDialog
        productId={detailId}
        onClose={() => setDetailId(null)}
        onSaved={() => {
          if (detailId) void refreshProduct(detailId);
        }}
        onOpenProduct={(id) => setDetailId(id)}
      />
    </div>
  );
}
