'use client';

import * as React from 'react';
import { ArrowUp, Bot, Copy, Loader2, MessageSquareText, Sparkles, User } from 'lucide-react';
import { useWorkspace } from '@/components/workspace/workspace-context';
import { Button, Spinner } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/toast';

const timeOf = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString('bs-BA', { hour: '2-digit', minute: '2-digit' });
};

const PRIMJERI = [
  'Koje sve dimenzije imate za PULSAR komodu i koje su cijene?',
  'Koliko košta dostava za 2 komada?',
  'Ima li proizvod na stanju i koliko komada?',
];

interface ThreadItem {
  id: string;
  kind: 'question' | 'answer';
  at: string;
  text: string;
  meta?: string;
  busy?: boolean;
}

/**
 * Jedan razgovor: upišeš pitanje i odgovor se pojavi odmah ispod, u istom toku.
 * Pitanja su „kupčeva", a odgovori su pripremljena poruka koju agent kopira.
 */
export function ChatPanel() {
  const { detail, replyBusy, sendMessage, generateReply, loadingSession } = useWorkspace();
  const { toast } = useToast();
  const [draft, setDraft] = React.useState('');
  const [pending, setPending] = React.useState(false);
  const bottomRef = React.useRef<HTMLDivElement | null>(null);
  const inputRef = React.useRef<HTMLTextAreaElement | null>(null);

  const items: ThreadItem[] = React.useMemo(() => {
    if (!detail) return [];
    const questions: ThreadItem[] = (detail.messages ?? []).map((message) => ({
      id: message.id,
      kind: message.senderType === 'customer' ? 'question' : 'answer',
      at: message.createdAt,
      text: message.content,
      meta: message.senderType === 'customer' ? 'Kupac' : 'Vi',
    }));
    const answers: ThreadItem[] = (detail.replies ?? []).map((reply) => ({
      id: reply.id,
      kind: 'answer',
      at: reply.createdAt,
      text: reply.fullText || reply.body,
      meta: 'Predloženi odgovor',
    }));
    return [...questions, ...answers].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  }, [detail]);

  React.useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [items.length, replyBusy]);

  const busy = pending || replyBusy;
  const lastAnswer = [...items].reverse().find((item) => item.kind === 'answer') ?? null;

  const submit = async () => {
    const text = draft.trim();
    if (!text || busy) return;
    setDraft('');
    setPending(true);
    try {
      await sendMessage(text, 'customer');
      await generateReply({ tone: 'balanced' });
    } catch (error) {
      toast({ title: 'Odgovor nije generisan', description: (error as Error).message, tone: 'error' });
    } finally {
      setPending(false);
      inputRef.current?.focus();
    }
  };

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast({ title: 'Kopirano', description: 'Odgovor je u međuspremniku.' });
    } catch {
      toast({ title: 'Kopiranje nije uspjelo', tone: 'error' });
    }
  };

  if (loadingSession && !detail) {
    return (
      <div className="panel flex h-full items-center justify-center">
        <Spinner className="h-5 w-5" />
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="panel flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
        <MessageSquareText className="h-6 w-6 text-muted-foreground" />
        <p className="text-[13px] font-medium">Nema otvorene sesije</p>
        <p className="max-w-[320px] text-[11.5px] leading-relaxed text-muted-foreground">
          Izaberi sesiju iznad ili napravi novu — pa upiši pitanje kupca. Odgovor se pojavljuje odmah ispod.
        </p>
      </div>
    );
  }

  return (
    <div className="panel flex h-full min-h-0 flex-col overflow-hidden">
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <Sparkles className="h-3.5 w-3.5 text-primary" />
        <span className="text-[12.5px] font-semibold">Razgovor</span>
        <span className="rounded-full bg-muted px-1.5 text-[10.5px] text-muted-foreground">
          {items.filter((item) => item.kind === 'question').length} pitanja · {items.filter((item) => item.kind === 'answer').length} odgovora
        </span>
        {lastAnswer ? (
          <button
            type="button"
            onClick={() => void copy(lastAnswer.text)}
            className="ml-auto inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
            title="Kopiraj zadnji odgovor (sa potpisom)"
          >
            <Copy className="h-3 w-3" /> Kopiraj zadnji odgovor
          </button>
        ) : (
          <span className="ml-auto text-[11px] text-muted-foreground">upiši pitanje — odgovor stiže odmah ispod</span>
        )}
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-3">
        {items.length === 0 ? (
          <div className="mt-6 space-y-2 rounded-xl border border-dashed px-3 py-4 text-center">
            <p className="text-[12px] font-medium">Počni pitanjem</p>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              upiši šta kupac pita — odgovor se pojavljuje odmah ispod
            </p>
            <div className="flex flex-wrap justify-center gap-1.5 pt-1">
              {PRIMJERI.map((primjer) => (
                <button
                  key={primjer}
                  type="button"
                  onClick={() => {
                    setDraft(primjer);
                    inputRef.current?.focus();
                  }}
                  className="rounded-full border px-2 py-1 text-[10.5px] text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
                >
                  {primjer}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {items.map((item) =>
          item.kind === 'question' ? (
            <div key={item.id} className="group flex items-end justify-end gap-1">
              <button
                type="button"
                onClick={() => void copy(item.text)}
                className="mb-1 rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-foreground group-hover:opacity-100"
                title="Kopiraj pitanje kupca"
              >
                <Copy className="h-3 w-3" />
              </button>
              <div className="max-w-[85%] rounded-2xl rounded-br-md bg-primary px-3 py-2 text-[12.5px] leading-[1.45] text-primary-foreground shadow-sm">
                <div className="mb-0.5 flex items-center justify-end gap-1 text-[10px] opacity-80">
                  <User className="h-2.5 w-2.5" /> {item.meta}
                  {timeOf(item.at) ? <span>· {timeOf(item.at)}</span> : null}
                </div>
                <div className="whitespace-pre-line">{item.text}</div>
              </div>
            </div>
          ) : (
            <div key={item.id} className="flex justify-start">
              <div className="max-w-[92%] rounded-2xl rounded-bl-md border bg-surface px-3 py-2 shadow-sm">
                <div className="mb-1 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                  <Bot className="h-3 w-3 text-primary" />
                  {item.meta}
                  {timeOf(item.at) ? <span>· {timeOf(item.at)}</span> : null}
                  <button
                    type="button"
                    onClick={() => void copy(item.text)}
                    className="ml-auto inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10.5px] transition-colors hover:border-primary/50 hover:bg-muted hover:text-foreground"
                    title="Kopiraj odgovor za kupca"
                  >
                    <Copy className="h-3 w-3" /> Kopiraj
                  </button>
                </div>
                <div className="whitespace-pre-line text-[12.5px] leading-[1.5]">{item.text}</div>
              </div>
            </div>
          ),
        )}

        {busy ? (
          <div className="flex justify-start">
            <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-md border bg-surface px-3 py-2 text-[11.5px] text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {pending ? 'šaljem pitanje…' : 'pripremam odgovor…'}
            </div>
          </div>
        ) : null}

        <div ref={bottomRef} />
      </div>

      <div className="border-t p-2">
        <div className="flex items-end gap-1.5">
          <textarea
            ref={inputRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                void submit();
              }
            }}
            rows={2}
            placeholder="Upiši pitanje kupca… (Enter šalje, Shift+Enter novi red)"
            className="min-h-[46px] flex-1 resize-none rounded-xl border bg-background px-3 py-2 text-[12.5px] leading-[1.4] outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <Button variant="primary" size="sm" className="h-[46px] px-3" loading={busy} onClick={() => void submit()}>
            <ArrowUp className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
