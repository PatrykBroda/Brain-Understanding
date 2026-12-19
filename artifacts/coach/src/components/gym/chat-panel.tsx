import { Fragment, useEffect, useRef, useState } from "react";
import { ArrowUp, Trash2 } from "lucide-react";
import type { useGymChat } from "@/hooks/use-gym";
import { GymError, dayKey, dayLabel, type ChatMessage } from "@/lib/gym";
import { cn } from "@/lib/utils";
import { Btn, ConfirmAction, ErrorLine, Panel } from "./primitives";

export type GymChat = ReturnType<typeof useGymChat>;

const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

function DaySeparator({ iso }: { iso: string }) {
  return (
    <div className="flex items-center gap-3 py-2" role="separator">
      <div className="flex-1 h-px bg-white/[0.06]" />
      <span className="type-meta text-foreground/45">{dayLabel(iso)}</span>
      <div className="flex-1 h-px bg-white/[0.06]" />
    </div>
  );
}

function Message({ m, canDelete, onDelete }: { m: ChatMessage; canDelete: boolean; onDelete: () => void }) {
  const mine = m.author.isMe;
  return (
    <div className={cn("group flex flex-col", mine ? "items-end" : "items-start")}>
      <div className="flex items-center gap-2 type-meta text-foreground/50 mb-1">
        <span className={mine ? "text-foreground/60" : "text-foreground/75"}>{mine ? "You" : m.author.name}</span>
        <span>{time(m.createdAt)}</span>
        {canDelete && (
          <ConfirmAction
            title="Delete this message?"
            description="It is removed for everyone in the gym."
            confirmLabel="Delete"
            onConfirm={onDelete}
            trigger={
              <button
                type="button"
                aria-label="Delete message"
                className="p-0.5 text-foreground/40 hover:text-destructive sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
              >
                <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
              </button>
            }
          />
        )}
      </div>
      {/* Plain text only: React escapes it. Never dangerouslySetInnerHTML for chat. */}
      <div
        className={cn(
          "max-w-[85%] sm:max-w-[75%] px-3.5 py-2 text-[14px] leading-relaxed whitespace-pre-wrap break-words border",
          mine ? "bg-primary/[0.09] border-primary/25 text-foreground" : "bg-white/[0.04] border-white/[0.06] text-foreground/90",
        )}
      >
        {m.text}
      </div>
    </div>
  );
}

export function ChatPanel({ chat }: { chat: GymChat }) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [sendErr, setSendErr] = useState<string | null>(null);
  const [delErr, setDelErr] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const lastId = chat.messages[chat.messages.length - 1]?.id ?? 0;

  // Keep pinned to the newest message unless the reader scrolled up.
  useEffect(() => {
    const el = listRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [lastId, chat.loaded]);

  const submit = async () => {
    const t = text.trim();
    if (!t || sending) return;
    setSending(true);
    setSendErr(null);
    try {
      await chat.send(t);
      setText("");
      stick.current = true;
    } catch (e) {
      setSendErr(e instanceof GymError ? e.message : "Couldn't send. Try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <Panel aria-label="Gym chat" className="p-0 sm:p-0 flex flex-col">
      <div
        ref={listRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
        }}
        className="h-[min(58vh,520px)] overflow-y-auto px-4 sm:px-5 py-4 space-y-3"
        aria-live="polite"
      >
        {chat.hasMore && (
          <div className="text-center">
            <Btn size="sm" variant="ghost" onClick={() => void chat.loadOlder()}>
              Load earlier messages
            </Btn>
          </div>
        )}
        {!chat.loaded && !chat.error && <div className="type-label text-foreground/50 text-center py-10">Loading messages…</div>}
        {chat.error && !chat.loaded && <div className="type-label text-destructive/90 text-center py-10">Couldn't load chat. Retrying…</div>}
        {chat.loaded && chat.messages.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-center gap-1">
            <div className="type-section text-foreground/80">No messages yet</div>
            <div className="type-caption text-foreground/50">Say hello to your training partners.</div>
          </div>
        )}
        {chat.messages.map((m, i) => {
          const prev = chat.messages[i - 1];
          const newDay = !prev || dayKey(prev.createdAt) !== dayKey(m.createdAt);
          return (
            <Fragment key={m.id}>
              {newDay && <DaySeparator iso={m.createdAt} />}
              <Message
                m={m}
                canDelete={chat.canModerate || m.author.isMe}
                onDelete={() => {
                  setDelErr(null);
                  chat.remove(m.id).catch(() => setDelErr("Couldn't delete that message."));
                }}
              />
            </Fragment>
          );
        })}
      </div>
      <form
        className="flex items-end gap-2 border-t border-white/[0.08] p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void submit();
            }
          }}
          rows={1}
          maxLength={1000}
          placeholder="Message your gym"
          aria-label="Message"
          className="flex-1 min-w-0 resize-none max-h-32 bg-black border border-white/15 px-3 py-2.5 text-[14px] text-foreground placeholder:text-foreground/35 focus:outline-none focus:border-primary/60"
        />
        <Btn type="submit" variant="primary" disabled={sending || !text.trim()} aria-label="Send" className="h-[42px] w-[42px] px-0">
          <ArrowUp className="w-4 h-4" />
        </Btn>
      </form>
      {(sendErr || delErr || text.length > 900) && (
        <div className="px-3 pb-3 flex justify-between gap-3">
          {sendErr || delErr ? <ErrorLine>{sendErr ?? delErr}</ErrorLine> : <span />}
          {text.length > 900 && <span className="type-meta text-foreground/50 tabular-nums">{text.length}/1000</span>}
        </div>
      )}
    </Panel>
  );
}
