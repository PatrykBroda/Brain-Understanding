import { ArrowRight } from "lucide-react";
import { useLeaderboard } from "@/hooks/use-gym";
import { formatCode, plural, type Gym } from "@/lib/gym";
import type { GymChat } from "./chat-panel";
import { Btn, CopyButton, Muted, Panel, PanelTitle, SkeletonBlock } from "./primitives";

function InviteCard({ gym }: { gym: Gym }) {
  if (!gym.code) return null;
  const shown = formatCode(gym.code);
  return (
    <Panel aria-label="Invite code">
      <PanelTitle>Invite code</PanelTitle>
      <div className="text-[34px] sm:text-[38px] font-light tracking-[0.22em] tabular-nums text-foreground leading-none">{shown}</div>
      <Muted className="mt-3">Training partners enter this code to join {gym.name}.</Muted>
      <div className="mt-4 flex flex-wrap gap-2">
        <CopyButton text={gym.code} label="Copy code" />
        <CopyButton text={`Join ${gym.name} on FRAME with code ${shown}`} label="Copy invite" variant="ghost" />
      </div>
    </Panel>
  );
}

function WeekCard({ onOpen }: { onOpen: () => void }) {
  const board = useLeaderboard(7, true);
  const me = board.data?.me ?? null;
  const total = board.data?.rows.length ?? 0;
  return (
    <Panel aria-label="Your week">
      <PanelTitle
        action={
          <Btn size="sm" variant="ghost" onClick={onOpen} className="-mr-3">
            Leaderboard <ArrowRight className="w-3.5 h-3.5" />
          </Btn>
        }
      >
        Your week
      </PanelTitle>
      {board.isPending ? (
        <SkeletonBlock className="h-20" />
      ) : board.isError || !me ? (
        <Muted>Your activity shows up here once you train with FRAME this week.</Muted>
      ) : (
        <>
          <div className="flex items-baseline gap-2">
            <span className="text-[34px] sm:text-[38px] font-light tabular-nums leading-none text-foreground">
              {me.hidden || me.rank == null ? me.score : `#${me.rank}`}
            </span>
            <span className="type-caption text-foreground/55">
              {me.hidden || me.rank == null ? (me.score === 1 ? "point" : "points") : `of ${total} · ${plural(me.score, "pt")}`}
            </span>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-3">
            <div className="border border-white/[0.06] px-3 py-2">
              <dt className="type-meta text-foreground/50">Missions</dt>
              <dd className="text-[18px] tabular-nums text-foreground/90">{me.missionsDone}</dd>
            </div>
            <div className="border border-white/[0.06] px-3 py-2">
              <dt className="type-meta text-foreground/50">Check-in days</dt>
              <dd className="text-[18px] tabular-nums text-foreground/90">{me.checkinDays}</dd>
            </div>
          </dl>
          {me.hidden && <Muted className="mt-3">You're hidden from the leaderboard.</Muted>}
        </>
      )}
    </Panel>
  );
}

function ChatPreview({ chat, onOpen }: { chat: GymChat; onOpen: () => void }) {
  const latest = chat.messages.slice(-3);
  return (
    <Panel aria-label="Latest in chat">
      <PanelTitle
        action={
          <Btn size="sm" variant="ghost" onClick={onOpen} className="-mr-3">
            Open chat <ArrowRight className="w-3.5 h-3.5" />
          </Btn>
        }
      >
        Latest in chat
      </PanelTitle>
      {!chat.loaded ? (
        chat.error ? <Muted>Couldn't load chat.</Muted> : <SkeletonBlock className="h-16" />
      ) : latest.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Muted>No messages yet. Start the conversation.</Muted>
          <Btn size="sm" variant="primary" onClick={onOpen}>
            Write a message
          </Btn>
        </div>
      ) : (
        <ul className="divide-y divide-white/[0.05]">
          {latest.map((m) => (
            <li key={m.id} className="py-2.5 first:pt-0 last:pb-0">
              <div className="flex items-baseline justify-between gap-3">
                <span className="type-label font-medium text-foreground/85 truncate">{m.author.isMe ? "You" : m.author.name}</span>
                <span className="type-meta text-foreground/40 flex-none">
                  {new Date(m.createdAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                </span>
              </div>
              <p className="type-caption text-foreground/70 line-clamp-2 break-words">{m.text}</p>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function OverviewPanel({ gym, chat, go }: { gym: Gym; chat: GymChat; go: (tab: "chat" | "leaderboard") => void }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <InviteCard gym={gym} />
      <WeekCard onOpen={() => go("leaderboard")} />
      <div className="md:col-span-2">
        <ChatPreview chat={chat} onOpen={() => go("chat")} />
      </div>
    </div>
  );
}
