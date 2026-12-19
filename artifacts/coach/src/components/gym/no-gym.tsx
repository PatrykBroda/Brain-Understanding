import { useState } from "react";
import { MessageSquare, Trophy, Users } from "lucide-react";
import { useGymActions } from "@/hooks/use-gym";
import { GYM_COLOR_PRESETS, GymError, cleanCodeInput, formatCode } from "@/lib/gym";
import { Btn, ErrorLine, Muted, Panel } from "./primitives";

const errorText = (e: unknown, fallback: string) => (e instanceof GymError ? e.message : e ? fallback : null);

function JoinCard() {
  const { join } = useGymActions();
  const [code, setCode] = useState("");
  const err = errorText(join.error, "Couldn't join. Try again.");
  return (
    <Panel aria-labelledby="join-title" className="border-primary/25">
      <h2 id="join-title" className="type-section text-foreground">
        Join with a code
      </h2>
      <Muted className="mt-1">Your gym gives you a 6-digit code. You can be in one gym at a time and leave whenever you like.</Muted>
      <form
        className="mt-5 flex flex-col sm:flex-row gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (code.length === 6) join.mutate(code);
        }}
      >
        <input
          value={formatCode(code)}
          onChange={(e) => setCode(cleanCodeInput(e.target.value))}
          placeholder="000 000"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          autoCorrect="off"
          spellCheck={false}
          autoFocus
          aria-label="6-digit gym code"
          aria-invalid={!!err}
          className="h-12 w-full sm:flex-1 min-w-0 bg-black border border-white/15 px-4 text-center sm:text-left text-[22px] tracking-[0.3em] tabular-nums text-foreground placeholder:text-foreground/20 focus:outline-none focus:border-primary/60"
        />
        <Btn type="submit" variant="primary" size="lg" disabled={join.isPending || code.length !== 6} className="sm:w-40">
          {join.isPending ? "Joining…" : "Join gym"}
        </Btn>
      </form>
      {err && <div className="mt-3"><ErrorLine>{err}</ErrorLine></div>}
    </Panel>
  );
}

function StartGym() {
  const { create, join } = useGymActions();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [tagline, setTagline] = useState("");
  const [color, setColor] = useState(0);
  const owned = create.error instanceof GymError ? create.error.ownedGym : null;
  const err = errorText(create.error, "Couldn't create the gym. Try again.");
  const preset = GYM_COLOR_PRESETS[color]!;
  const ready = name.trim().length >= 3;

  return (
    <Panel aria-labelledby="start-title">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 id="start-title" className="type-section text-foreground/90">
            Start a gym
          </h2>
          <Muted className="mt-1">Run a gym or a training group? Create it and share the code.</Muted>
        </div>
        {!open && (
          <Btn onClick={() => setOpen(true)} className="sm:w-40">
            Start a gym
          </Btn>
        )}
      </div>
      {open && (
        <form
          className="mt-5 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (ready)
              create.mutate({ name: name.trim(), tagline: tagline.trim() || undefined, primaryColor: preset.primary, accentColor: preset.accent });
          }}
        >
          <label className="block">
            <span className="type-label text-foreground/70">Gym name</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={50}
              placeholder="e.g. Northside BJJ"
              className="mt-1.5 h-11 w-full bg-black border border-white/15 px-3 text-foreground placeholder:text-foreground/30 focus:outline-none focus:border-primary/60"
            />
          </label>
          <label className="block">
            <span className="type-label text-foreground/70">Tagline (optional)</span>
            <input
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              maxLength={120}
              className="mt-1.5 h-11 w-full bg-black border border-white/15 px-3 text-foreground placeholder:text-foreground/30 focus:outline-none focus:border-primary/60"
            />
          </label>
          <div>
            <span className="type-label text-foreground/70">Colour</span>
            <div className="mt-2 flex items-center gap-2.5" role="radiogroup" aria-label="Gym colour">
              {GYM_COLOR_PRESETS.map((p, i) => (
                <button
                  key={p.label}
                  type="button"
                  role="radio"
                  aria-checked={color === i}
                  aria-label={p.label}
                  onClick={() => setColor(i)}
                  className="w-7 h-7 border transition-[outline] outline-offset-2"
                  style={{
                    background: p.primary,
                    borderColor: "rgba(255,255,255,0.15)",
                    outline: color === i ? "1px solid rgba(255,255,255,0.8)" : "none",
                  }}
                />
              ))}
            </div>
          </div>
          {owned ? (
            <div role="alert" className="border border-primary/30 bg-primary/[0.06] p-4 space-y-3">
              <p className="type-caption text-foreground/85">
                You already own <span className="text-foreground">{owned.name}</span>. Rejoin it with its code{" "}
                <span className="tabular-nums tracking-[0.15em] text-foreground">{owned.codeDisplay}</span>.
              </p>
              <Btn variant="primary" size="sm" disabled={join.isPending} onClick={() => join.mutate(owned.code)}>
                {join.isPending ? "Rejoining…" : `Rejoin ${owned.name}`}
              </Btn>
            </div>
          ) : (
            err && <ErrorLine>{err}</ErrorLine>
          )}
          <div className="flex gap-2 pt-1">
            <Btn type="submit" variant="primary" disabled={create.isPending || !ready}>
              {create.isPending ? "Creating…" : "Create gym"}
            </Btn>
            <Btn variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Btn>
          </div>
        </form>
      )}
    </Panel>
  );
}

const PERKS = [
  { icon: MessageSquare, text: "A chat with your training partners" },
  { icon: Trophy, text: "A weekly leaderboard of missions and check-ins" },
  { icon: Users, text: "Your gym's name and colours on your fighter card" },
] as const;

/** Shown only when the server says you are in no gym (never while loading). */
export function NoGym() {
  return (
    <div className="space-y-5">
      <div className="mb-8">
        <h1 className="font-sans font-light text-[28px] leading-tight text-foreground">Your gym</h1>
        <p className="mt-2 type-caption text-foreground/65 max-w-lg">You're not in a gym yet. Joining one gives you:</p>
        <ul className="mt-3 space-y-1.5">
          {PERKS.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-center gap-2.5 type-caption text-foreground/75">
              <Icon className="w-3.5 h-3.5 text-primary/80" strokeWidth={1.5} />
              {text}
            </li>
          ))}
        </ul>
      </div>
      <JoinCard />
      <StartGym />
    </div>
  );
}
