'use client';

import * as React from 'react';
import { ChevronDown, Copy, ListChecks, Package, Trash2, Truck, X } from 'lucide-react';
import { Button } from '@/components/ui/primitives';
import { formatMoney } from '@/lib/domain/money';
import { buildSelectionMessage } from '@/lib/domain/articleMessage';
import { deliveryForWeight } from '@/lib/domain/weightDelivery';
import type { CalculatorConfig } from '@/lib/domain/types';
import { useToast } from '@/components/ui/toast';
import { copyText } from '@/lib/clipboard';
import type { SelectionItem } from '@/lib/client/selectionSet';

/**
 * „Izbor" — donji LIJEVI ugao. Za razliku od obračuna (desno, narudžba sa
 * ukupnim iznosom), izbor je ponuda: svaki artikal ima svoju cijenu i svoju
 * dostavu pojedinačno, jer kupac bira jedan od njih.
 */
export function SelectionDock({
  items,
  calculator,
  signatureText = '',
  onRemove,
  onClear,
  onOpenProduct,
}: {
  items: SelectionItem[];
  calculator?: CalculatorConfig | null;
  signatureText?: string;
  onRemove: (productId: string) => void;
  onClear: () => void;
  onOpenProduct?: (productId: string) => void;
}) {
  const [open, setOpen] = React.useState(true);
  const { toast } = useToast();

  React.useEffect(() => {
    if (items.length) setOpen(true);
  }, [items.length]);

  if (!items.length) return null;

  /** Dostava za jedan artikal pojedinačno (iz njegove težine). */
  const deliveryFor = (item: SelectionItem) =>
    calculator ? deliveryForWeight(item.weightKg ?? null, calculator) : null;

  const copyForCustomer = async () => {
    const text = buildSelectionMessage({
      items: items.map((item) => {
        const delivery = deliveryFor(item);
        const amount = delivery?.amount ?? null;
        return {
          name: item.name,
          priceKm: item.unitPrice,
          deliveryAmountKm: amount,
          totalKm: amount === null ? null : Math.round((item.unitPrice + amount) * 100) / 100,
        };
      }),
      signature: signatureText,
    });
    const ok = await copyText(text);
    if (ok) toast({ title: 'Tekst kopiran', description: 'Spremno za razgovor s kupcem.', tone: 'success' });
    else
      toast({
        title: 'Kopiranje nije uspjelo',
        description: 'Selektujte tekst ručno i kopirajte (Ctrl+C).',
        tone: 'error',
      });
  };

  return (
    <div className="fixed bottom-3 left-3 z-40 w-[336px] overflow-hidden rounded-xl border bg-surface shadow-2xl">
      <div className="flex items-center gap-1.5 border-b bg-muted/50 px-2.5 py-2">
        <ListChecks className="h-3.5 w-3.5 text-primary" />
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
        >
          <span className="truncate text-[12px] font-semibold">Izbor (opcije)</span>
          <span className="rounded-full bg-primary/15 px-1.5 text-[10.5px] font-medium text-primary">
            {items.length}
          </span>
          <ChevronDown
            className={`ml-auto h-3 w-3 text-muted-foreground transition-transform ${open ? '' : 'rotate-180'}`}
          />
        </button>
        <button
          type="button"
          onClick={onClear}
          title="Očisti izbor"
          className="text-muted-foreground hover:text-foreground"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          title="Sakrij"
          className="text-muted-foreground hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {open ? (
        <>
          <ul className="max-h-[44vh] divide-y overflow-y-auto">
            {items.map((item) => {
              const delivery = deliveryFor(item);
              const total = delivery ? item.unitPrice + delivery.amount : null;
              return (
                <li
                  key={item.productId}
                  className="group flex cursor-pointer items-start gap-2 px-2.5 py-2 transition-colors hover:bg-muted/40"
                  onClick={() => onOpenProduct?.(item.productId)}
                  title="Otvori detalje proizvoda"
                >
                  <div className="relative grid h-[54px] w-[54px] shrink-0 place-items-center overflow-hidden rounded-lg border bg-surface">
                    <Package className="h-4 w-4 text-muted-foreground" aria-hidden />
                    {item.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.imageUrl}
                        alt=""
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 h-full w-full object-contain p-0.5"
                        onError={(event) => {
                          event.currentTarget.style.display = 'none';
                        }}
                      />
                    ) : null}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-1">
                      <p className="line-clamp-2 flex-1 text-[12px] font-medium leading-[1.3]">{item.name}</p>
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          onRemove(item.productId);
                        }}
                        title="Ukloni iz izbora"
                        className="shrink-0 opacity-60 transition-opacity group-hover:opacity-100"
                      >
                        <X className="h-3 w-3 text-muted-foreground hover:text-foreground" />
                      </button>
                    </div>
                    <div className="mt-1 flex items-baseline justify-between gap-2 text-[11px]">
                      <span className="font-semibold tabular-nums">{formatMoney(item.unitPrice, item.currency)}</span>
                      <span className="text-muted-foreground tabular-nums">
                        {delivery ? `+ dov. ${formatMoney(delivery.amount, delivery.currency)}` : 'dov. —'}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-baseline justify-between gap-2 text-[10.5px] text-muted-foreground">
                      <span className="tabular-nums">
                        {total !== null ? `s dostavom ${formatMoney(total, item.currency)}` : 'dostava se računa'}
                      </span>
                      <span className="flex items-center gap-1 truncate font-mono">{item.sku ?? ''}</span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="space-y-1 border-t px-2.5 py-2">
            <p className="text-[10.5px] text-muted-foreground">
              Ponuda pojedinačno — kupac bira jedan artikal, svaki ima svoju cijenu i dostavu.
            </p>
            <Button
              variant="primary"
              size="sm"
              className="h-7 w-full text-[11.5px]"
              onClick={() => void copyForCustomer()}
              title="Kopiraj tekst za razgovor s kupcem (svaki artikal svojom cijenom i dostavom)"
            >
              <Copy className="h-3 w-3" /> Kopiraj tekst za kupca
            </Button>
          </div>
        </>
      ) : null}
    </div>
  );
}
