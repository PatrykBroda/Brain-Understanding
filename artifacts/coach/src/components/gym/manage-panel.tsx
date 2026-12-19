import { useState } from "react";
import { EyeOff } from "lucide-react";
import { useGymActions, useGymMembers } from "@/hooks/use-gym";
import { GYM_COLOR_PRESETS, GymError, formatCode, joinedLabel, type Gym, type GymMember } from "@/lib/gym";
import { Btn, ConfirmAction, ErrorLine, Initial, Muted, Panel, PanelTitle, RoleBadge, SkeletonBlock } from "./primitives";

const errText = (e: unknown) => (e instanceof GymError ? e.message : e ? "Something went wrong. Try again." : null);

function MemberRow({ m, gym }: { m: GymMember; gym: Gym }) {
  const { removeMember } = useGymActions();
  const owner = m.role === "owner" || m.isOwner;
  return (
    <li className="flex items-center gap-3 py-3">
      <Initial name={m.name} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="truncate text-[14px] text-foreground/90">{m.name}</span>
          <RoleBadge role={owner ? "owner" : "member"} />
        </div>
        <div className="type-meta text-foreground/50 flex items-center gap-2">
          {joinedLabel(m.joinedAt) || "Joined date unknown"}
          {m.leaderboardVisible === false && (
            <span className="inline-flex items-center gap-1" title="Hidden from the leaderboard">
              <EyeOff className="w-3 h-3" /> hidden
            </span>
          )}
        </div>
      </div>
      {!owner && (
        <ConfirmAction
          title={`Remove ${m.name}?`}
          description={`They leave ${gym.name} and lose access to the chat and leaderboard. They can rejoin with the code unless you change it.`}
          confirmLabel="Remove"
          onConfirm={() => removeMember.mutate({ gymId: gym.id, fighterId: m.fighterId })}
          trigger={
            <Btn size="sm" variant="ghost" className="text-foreground/55 hover:text-destructive" disabled={removeMember.isPending}>
              Remove
            </Btn>
          }
        />
      )}
    </li>
  );
}

function MembersCard({ gym }: { gym: Gym }) {
  const q = useGymMembers(gym.id, true);
  const { removeMember } = useGymActions();
  // Owner first, then by join date (oldest first).
  const members = [...(q.data?.members ?? [])].sort(
    (a, b) => Number(b.isOwner) - Number(a.isOwner) || (a.joinedAt ?? "").localeCompare(b.joinedAt ?? ""),
  );
  return (
    <Panel aria-label="Members">
      <PanelTitle>Members{q.data ? ` · ${members.length}` : ""}</PanelTitle>
      {q.isPending ? (
        <div className="space-y-2">
          <SkeletonBlock className="h-12" />
          <SkeletonBlock className="h-12" />
        </div>
      ) : q.isError ? (
        <div className="space-y-3">
          <ErrorLine>Couldn't load members.</ErrorLine>
          <Btn size="sm" onClick={() => void q.refetch()}>Try again</Btn>
        </div>
      ) : members.length === 0 ? (
        <Muted>No members yet. Share the invite code.</Muted>
      ) : (
        <ul className="divide-y divide-white/[0.05] -my-3">
          {members.map((m) => (
            <MemberRow key={m.fighterId} m={m} gym={gym} />
          ))}
        </ul>
      )}
      {removeMember.error && <div className="mt-3"><ErrorLine>{errText(removeMember.error)}</ErrorLine></div>}
    </Panel>
  );
}

function CodeCard({ gym }: { gym: Gym }) {
  const { rotateCode } = useGymActions();
  return (
    <Panel aria-label="Join code">
      <PanelTitle>Join code</PanelTitle>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <span className="text-[26px] font-light tracking-[0.22em] tabular-nums text-foreground">{gym.code ? formatCode(gym.code) : "—"}</span>
        <ConfirmAction
          title="Change the join code?"
          description="The current code stops working straight away. Everyone already in the gym stays in."
          confirmLabel="Change code"
          onConfirm={() => rotateCode.mutate(gym.id)}
          trigger={
            <Btn size="sm" disabled={rotateCode.isPending}>
              {rotateCode.isPending ? "Changing…" : "Change code"}
            </Btn>
          }
        />
      </div>
      <Muted className="mt-2">Change it if the code was shared somewhere it shouldn't have been.</Muted>
      {rotateCode.error && <div className="mt-3"><ErrorLine>{errText(rotateCode.error)}</ErrorLine></div>}
    </Panel>
  );
}

function DetailsCard({ gym }: { gym: Gym }) {
  const { update } = useGymActions();
  const [tagline, setTagline] = useState(gym.tagline);
  const [location, setLocation] = useState(gym.location);
  const presetIdx = GYM_COLOR_PRESETS.findIndex((p) => p.primary.toUpperCase() === gym.primaryColor.toUpperCase());
  const [color, setColor] = useState(presetIdx);
  const dirty = tagline !== gym.tagline || location !== gym.location || color !== presetIdx;
  const input =
    "mt-1.5 h-10 w-full bg-black border border-white/15 px-3 text-[14px] text-foreground placeholder:text-foreground/30 focus:outline-none focus:border-primary/60";
  return (
    <Panel aria-label="Gym details">
      <PanelTitle>Gym details</PanelTitle>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          const p = color >= 0 ? GYM_COLOR_PRESETS[color] : undefined;
          update.mutate(
            {
              gymId: gym.id,
              patch: {
                tagline: tagline.trim(),
                location: location.trim(),
                ...(p && color !== presetIdx ? { primaryColor: p.primary, accentColor: p.accent } : {}),
              },
            },
          );
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="type-label text-foreground/70">Tagline</span>
            <input value={tagline} onChange={(e) => setTagline(e.target.value)} maxLength={120} className={input} />
          </label>
          <label className="block">
            <span className="type-label text-foreground/70">Location</span>
            <input value={location} onChange={(e) => setLocation(e.target.value)} maxLength={120} placeholder="City" className={input} />
          </label>
        </div>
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
                className="w-7 h-7 border outline-offset-2"
                style={{ background: p.primary, borderColor: "rgba(255,255,255,0.15)", outline: color === i ? "1px solid rgba(255,255,255,0.8)" : "none" }}
              />
            ))}
          </div>
        </div>
        <div className="flex items-center gap-3 pt-1">
          <Btn type="submit" variant="primary" size="sm" disabled={!dirty || update.isPending}>
            {update.isPending ? "Saving…" : "Save changes"}
          </Btn>
          {update.error && <ErrorLine>{errText(update.error)}</ErrorLine>}
        </div>
      </form>
    </Panel>
  );
}

/** Owner / site admin tools. Rendered only when gym.canManage. */
export function ManagePanel({ gym }: { gym: Gym }) {
  return (
    <div className="space-y-4">
      <MembersCard gym={gym} />
      <div className="grid gap-4 md:grid-cols-2 md:items-start">
        <CodeCard gym={gym} />
        <DetailsCard key={`${gym.tagline}|${gym.location}|${gym.primaryColor}`} gym={gym} />
      </div>
    </div>
  );
}
