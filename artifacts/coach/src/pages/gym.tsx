import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { ChevronLeft, Copy, Check } from "lucide-react";
import { useGym, useGymActions, useGymChat, useLeaderboard } from "@/hooks/use-gym";
import { GymWordmark } from "@/components/gym-wordmark";
import { GYM_COLOR_PRESETS, GymError, cleanCodeInput, formatCode, type Gym } from "@/lib/gym";

function JoinForm() {
  const { join } = useGymActions();
  const [code, setCode] = useState("");
  const err = join.error instanceof GymError ? join.error.message : join.error ? "Couldn't join. Try again." : null;
  return (
    <form
      className="max-w-sm mx-auto text-center"
      onSubmit={(e) => {
        e.preventDefault();
        if (code.length === 6) join.mutate(code);
      }}
    >
      <div className="type-label font-medium text-foreground/80">Join your gym</div>
      <p className="mt-3 font-sans font-extralight text-[0.95rem] leading-relaxed text-foreground/80">
        Enter the code your gym gave you. You can be in one gym at a time and can leave whenever you like.
      </p>
      <input
        value={code}
        onChange={(e) => setCode(cleanCodeInput(e.target.value))}
        placeholder="6-digit code"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={7}
        autoCorrect="off"
        spellCheck={false}
        aria-label="Gym code"
        className="mt-6 w-full bg-transparent border border-white/15 px-4 py-3 text-center tracking-[0.25em] text-foreground placeholder:text-foreground/40 placeholder:tracking-normal focus:outline-none focus:border-primary/50"
      />
      {err && (
        <div role="alert" className="mt-3 type-label font-medium text-destructive">
          {err}
        </div>
      )}
      <button
        type="submit"
        disabled={join.isPending || code.length !== 6}
        className="mt-4 w-full border border-primary/50 text-primary py-3 type-label font-medium hover:bg-primary/10 disabled:opacity-40"
      >
        {join.isPending ? "Joining…" : "Join"}
      </button>
    </form>
  );
}

function CreateGymForm() {
  const { create } = useGymActions();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [tagline, setTagline] = useState("");
  const [color, setColor] = useState(0);
  const err = create.error instanceof GymError ? create.error.message : create.error ? "Couldn't create the gym. Try again." : null;
  if (!open) {
    return (
      <div className="max-w-sm mx-auto text-center mt-10 pt-8 border-t border-white/10">
        <p className="font-sans font-extralight text-[0.95rem] text-foreground/80">Run a gym? Set up yours and share the code.</p>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-4 w-full border border-white/25 text-foreground py-3 type-label font-medium hover:bg-white/5"
        >
          Create a gym
        </button>
      </div>
    );
  }
  const preset = GYM_COLOR_PRESETS[color]!;
  const ready = name.trim().length >= 3;
  return (
    <form
      className="max-w-sm mx-auto mt-10 pt-8 border-t border-white/10"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) create.mutate({ name: name.trim(), tagline: tagline.trim() || undefined, primaryColor: preset.primary, accentColor: preset.accent });
      }}
    >
      <div className="type-label font-medium text-foreground/80 text-center">Create a gym</div>
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={50}
        placeholder="Gym name"
        aria-label="Gym name"
        className="mt-5 w-full bg-transparent border border-white/15 px-4 py-3 text-foreground placeholder:text-foreground/40 focus:outline-none focus:border-primary/50"
      />
      <input
        value={tagline}
        onChange={(e) => setTagline(e.target.value)}
        maxLength={120}
        placeholder="Tagline (optional)"
        aria-label="Tagline"
        className="mt-3 w-full bg-transparent border border-white/15 px-4 py-3 text-foreground placeholder:text-foreground/40 focus:outline-none focus:border-primary/50"
      />
      <div className="mt-4 flex items-center justify-center gap-3" role="radiogroup" aria-label="Gym colour">
        {GYM_COLOR_PRESETS.map((p, i) => (
          <button
            key={p.label}
            type="button"
            role="radio"
            aria-checked={color === i}
            aria-label={p.label}
            onClick={() => setColor(i)}
            className="w-8 h-8 rounded-full border-2"
            style={{ background: p.primary, borderColor: color === i ? "#fff" : "transparent" }}
          />
        ))}
      </div>
      {err && (
        <div role="alert" className="mt-3 type-label font-medium text-destructive text-center">
          {err}
        </div>
      )}
      <button
        type="submit"
        disabled={create.isPending || !ready}
        className="mt-4 w-full border border-primary/50 text-primary py-3 type-label font-medium hover:bg-primary/10 disabled:opacity-40"
      >
        {create.isPending ? "Creating…" : "Create gym"}
      </button>
    </form>
  );
}

function CodeChip({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const shown = formatCode(code);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard?.writeText(code).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        });
      }}
      className="inline-flex items-center gap-2 border border-white/15 px-3 py-1.5 type-label tracking-[0.18em] text-foreground/85 hover:border-white/30"
      aria-label="Copy gym join code"
    >
      {shown}
      {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
    </button>
  );
}

function Chat({ gym }: { gym: Gym }) {
  const chat = useGymChat(true);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [sendErr, setSendErr] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const listRef = useRef<HTMLDivElement>(null);
  const count = chat.messages.length;

  useEffect(() => {
    if (stick.current) endRef.current?.scrollIntoView({ block: "end" });
  }, [count]);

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
    <section aria-label="Gym chat" className="mt-10">
      <div className="type-label font-medium text-foreground/80 mb-3">Gym chat</div>
      <div
        ref={listRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
        }}
        className="border border-white/[0.08] h-80 overflow-y-auto px-4 py-3 space-y-3"
      >
        {chat.hasMore && (
          <button type="button" onClick={() => void chat.loadOlder()} className="type-meta text-foreground/60 underline underline-offset-4">
            Earlier messages
          </button>
        )}
        {!chat.loaded && !chat.error && <div className="text-foreground/75 text-xs text-center py-6">Loading…</div>}
        {chat.error && !chat.loaded && <div className="text-destructive text-xs text-center py-6">Couldn't load chat.</div>}
        {chat.loaded && count === 0 && (
          <div className="text-foreground/75 text-xs text-center py-6">No messages yet. Say oss.</div>
        )}
        {chat.messages.map((m) => (
          <div key={m.id} className={m.author.isMe ? "text-right" : ""}>
            <div className="type-meta text-foreground/60">
              {m.author.isMe ? "You" : m.author.name} ·{" "}
              {new Date(m.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              {(chat.canModerate || m.author.isMe) && (
                <button
                  type="button"
                  aria-label="Delete message"
                  onClick={() => void chat.remove(m.id).catch(() => undefined)}
                  className="ml-2 underline underline-offset-4 hover:text-foreground"
                >
                  delete
                </button>
              )}
            </div>
            {/* Plain text only: React escapes it, never use dangerouslySetInnerHTML for chat. */}
            <div
              className="inline-block max-w-[85%] mt-1 px-3 py-2 text-left text-[14px] whitespace-pre-wrap break-words"
              style={m.author.isMe ? { background: gym.primaryColor, color: gym.onPrimary } : { background: "rgba(255,255,255,0.06)" }}
            >
              {m.text}
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={1000}
          placeholder="Message your gym"
          aria-label="Message"
          className="flex-1 min-w-0 bg-transparent border border-white/15 px-3 py-2 text-foreground placeholder:text-foreground/40 focus:outline-none focus:border-primary/50"
        />
        <button
          type="submit"
          disabled={sending || !text.trim()}
          className="border border-primary/50 text-primary px-4 type-label font-medium hover:bg-primary/10 disabled:opacity-40"
        >
          Send
        </button>
      </form>
      {sendErr && (
        <div role="alert" className="mt-2 type-meta text-destructive">
          {sendErr}
        </div>
      )}
    </section>
  );
}

function Board({ gym }: { gym: Gym }) {
  const [windowDays, setWindowDays] = useState<7 | 30>(7);
  const board = useLeaderboard(windowDays, true);
  const { setVisible } = useGymActions();
  const me = board.data?.me ?? null;
  return (
    <section aria-label="Gym leaderboard" className="mt-10">
      <div className="flex items-center justify-between mb-3">
        <div className="type-label font-medium text-foreground/80">Leaderboard</div>
        <div className="flex border border-white/15" role="group" aria-label="Window">
          {([7, 30] as const).map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={windowDays === d}
              onClick={() => setWindowDays(d)}
              className="px-3 py-1 type-meta"
              style={windowDays === d ? { background: gym.primaryColor, color: gym.onPrimary } : undefined}
            >
              {d} days
            </button>
          ))}
        </div>
      </div>
      <p className="type-meta text-foreground/70 mb-4">
        Missions you tick off plus days you check in, over the last {windowDays} days. Names and counts only.
      </p>

      {board.isLoading ? (
        <div className="text-foreground/75 text-xs py-6 text-center">Loading…</div>
      ) : board.isError ? (
        <div className="text-destructive text-xs py-6 text-center">Couldn't load the leaderboard.</div>
      ) : board.data!.rows.length === 0 ? (
        <div className="text-foreground/75 text-xs py-6 text-center">No one on the board yet.</div>
      ) : (
        <ol className="border border-white/[0.08] divide-y divide-white/[0.06]">
          {board.data!.rows.map((r) => (
            <li
              key={`${r.rank}-${r.name}-${r.score}-${r.isMe}`}
              className="flex items-center gap-3 px-4 py-3"
              style={r.isMe ? { background: `${gym.primaryColor}26` } : undefined}
            >
              <span className="w-6 tabular-nums type-label font-medium text-foreground/80">{r.rank}</span>
              <span className="flex-1 min-w-0 truncate font-sans text-[14px] text-foreground/90">
                {r.name}
                {r.isMe && <span className="ml-2 type-meta text-foreground/60">you</span>}
              </span>
              <span className="type-meta text-foreground/65 tabular-nums">
                {r.missionsDone} missions · {r.checkinDays} check-ins
              </span>
              <span className="w-8 text-right tabular-nums font-medium text-foreground">{r.score}</span>
            </li>
          ))}
        </ol>
      )}

      {me?.hidden && (
        <p className="mt-3 type-meta text-foreground/70">You're hidden from the board (your score: {me.score}).</p>
      )}
      <label className="mt-4 flex items-center gap-2 type-meta text-foreground/75">
        <input
          type="checkbox"
          checked={me ? !me.hidden : true}
          disabled={setVisible.isPending}
          onChange={(e) => setVisible.mutate(e.target.checked, { onSuccess: () => void board.refetch() })}
        />
        Show me on the gym leaderboard
      </label>
    </section>
  );
}

export default function GymPage() {
  const { data, isLoading, isError } = useGym();
  const { leave } = useGymActions();
  const gym = data?.gym ?? null;

  return (
    <div className="relative flex flex-col h-[100dvh] text-foreground font-sans overflow-hidden" style={{ background: "#000" }}>
      <header className="relative z-10 flex-none flex items-center justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 border-b border-border/60 bg-background/95">
        <Link href="/profile" className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors">
          <ChevronLeft className="w-5 h-5" strokeWidth={1.5} />
          <span className="type-label font-medium">Profile</span>
        </Link>
        <div className="font-sans font-extralight text-[13px] text-foreground/90">Gym</div>
        <div className="w-[74px]" aria-hidden />
      </header>

      <main className="relative z-10 flex-1 overflow-y-auto">
        <div className="max-w-2xl mx-auto px-6 py-9">
          {isLoading ? (
            <div className="text-center text-foreground/75 text-xs pt-12">Loading…</div>
          ) : isError ? (
            <div className="text-center text-destructive text-xs pt-12">Couldn't load your gym.</div>
          ) : !gym ? (
            <>
              <JoinForm />
              <CreateGymForm />
            </>
          ) : (
            <>
              <div
                className="p-6 border"
                style={{
                  background: `linear-gradient(135deg, ${gym.primaryColor}, #0a0a0a 140%)`,
                  borderColor: `${gym.accentColor}33`,
                  color: gym.onPrimary,
                }}
              >
                <GymWordmark gym={gym} height={48} />
                {gym.tagline && <p className="mt-4 text-[13px] opacity-90">{gym.tagline}</p>}
                <div className="mt-2 type-meta opacity-80">
                  {gym.location ? `${gym.location} · ` : ""}
                  {gym.memberCount} {gym.memberCount === 1 ? "member" : "members"}
                </div>
              </div>

              {gym.code && (
                <div className="mt-5">
                  <div className="type-meta text-foreground/70 mb-2">Gym code (share it with training partners)</div>
                  <CodeChip code={gym.code} />
                </div>
              )}

              <Chat gym={gym} />

              <Board gym={gym} />

              <div className="mt-12 text-center">
                <button
                  type="button"
                  disabled={leave.isPending}
                  onClick={() => {
                    if (window.confirm(`Leave ${gym.name}?`)) leave.mutate();
                  }}
                  className="type-meta text-foreground/60 underline underline-offset-4 hover:text-foreground"
                >
                  Leave this gym
                </button>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
