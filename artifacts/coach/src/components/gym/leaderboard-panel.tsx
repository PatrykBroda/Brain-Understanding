import { useState } from "react";
import { Switch } from "@/components/ui/switch";
import { useGymActions, useLeaderboard } from "@/hooks/use-gym";
import { plural, type LeaderboardRow } from "@/lib/gym";
import { cn } from "@/lib/utils";
import { Btn, Muted, Panel, Segmented, SkeletonBlock } from "./primitives";

const detail = (r: Pick<LeaderboardRow, "missionsDone" | "checkinDays">) =>
  `${plural(r.missionsDone, "mission")} · ${plural(r.checkinDays, "check-in day")}`;

const MEDAL = ["border-primary/60", "border-white/30", "border-white/20"] as const;

function Podium({ rows }: { rows: LeaderboardRow[] }) {
  // Visual order 2-1-3 so first place sits in the middle, raised.
  const order = [rows[1], rows[0], rows[2]];
  return (
    <ol className="grid grid-cols-3 gap-2 sm:gap-3 items-end" aria-label="Top three">
      {order.map((r, i) =>
        r ? (
          <li
            key={`${r.rank}-${r.name}`}
            className={cn(
              "flex flex-col items-center text-center border-t-2 px-2 pb-3 bg-white/[0.02]",
              MEDAL[Math.min(r.rank - 1, 2)],
              i === 1 ? "pt-5 sm:pt-6" : "pt-3 sm:pt-4",
              r.isMe && "bg-primary/[0.08]",
            )}
          >
            <span className={cn("tabular-nums font-light leading-none", r.rank === 1 ? "text-[30px] text-primary" : "text-[24px] text-foreground/75")}>
              {r.rank}
            </span>
            <span className="mt-2 w-full truncate type-label font-medium text-foreground/90">
              {r.name}
              {r.isMe && <span className="text-foreground/50 font-normal"> (you)</span>}
            </span>
            <span className="mt-0.5 type-meta text-foreground/55 tabular-nums">{plural(r.score, "pt")}</span>
          </li>
        ) : (
          <li key={`empty-${i}`} aria-hidden />
        ),
      )}
    </ol>
  );
}

function Row({ r }: { r: LeaderboardRow }) {
  return (
    <li className={cn("flex items-center gap-3 px-4 py-3", r.isMe && "bg-primary/[0.08] shadow-[inset_2px_0_0_hsl(var(--primary))]")}>
      <span className="w-6 text-right tabular-nums type-label text-foreground/55">{r.rank}</span>
      <div className="flex-1 min-w-0">
        <div className="truncate text-[14px] text-foreground/90">
          {r.name}
          {r.isMe && <span className="ml-1.5 type-meta text-foreground/50">you</span>}
        </div>
        <div className="type-meta text-foreground/50">{detail(r)}</div>
      </div>
      <span className="tabular-nums text-[15px] text-foreground">{r.score}</span>
    </li>
  );
}

export function LeaderboardPanel() {
  const [windowDays, setWindowDays] = useState<7 | 30>(7);
  const board = useLeaderboard(windowDays, true);
  const { setVisible } = useGymActions();
  const data = board.data;
  const me = data?.me ?? null;
  const rows = data?.rows ?? [];
  const myRowShownBelow = rows.slice(3).some((r) => r.isMe);

  return (
    <Panel aria-label="Gym leaderboard">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
        <h2 className="type-section text-foreground/90">Leaderboard</h2>
        <Segmented<7 | 30>
          label="Period"
          value={windowDays}
          onChange={setWindowDays}
          options={[
            { value: 7, label: "7 days" },
            { value: 30, label: "30 days" },
          ]}
        />
      </div>
      <Muted className="mb-5">One point per mission completed and per day checked in, last {windowDays} days. Only names and counts are shown.</Muted>

      {board.isPending ? (
        <div className="space-y-2">
          <SkeletonBlock className="h-24" />
          <SkeletonBlock className="h-12" />
          <SkeletonBlock className="h-12" />
        </div>
      ) : board.isError ? (
        <div className="py-8 text-center space-y-3">
          <div className="type-label text-destructive/90">Couldn't load the leaderboard.</div>
          <Btn size="sm" onClick={() => void board.refetch()}>Try again</Btn>
        </div>
      ) : rows.length === 0 ? (
        <div className="py-10 text-center">
          <div className="type-section text-foreground/80">No one on the board yet</div>
          <Muted className="mt-1">Complete a mission or check in to get on it.</Muted>
        </div>
      ) : (
        <>
          <Podium rows={rows.slice(0, 3)} />
          {rows.length > 3 && (
            <ol className="mt-4 border border-white/[0.06] divide-y divide-white/[0.05]" start={4}>
              {rows.slice(3).map((r, i) => (
                <Row key={`${i}-${r.rank}-${r.name}`} r={r} />
              ))}
            </ol>
          )}
        </>
      )}

      {me && (me.hidden || (!myRowShownBelow && (me.rank ?? 0) > 3)) && (
        <div className="mt-4 border border-white/[0.06] px-4 py-3 type-caption text-foreground/70">
          {me.hidden
            ? `You're hidden from the board. Your score: ${plural(me.score, "pt")} (${detail(me)}).`
            : `You: #${me.rank} · ${plural(me.score, "pt")}`}
        </div>
      )}

      <label className="mt-5 pt-5 border-t border-white/[0.06] flex items-center justify-between gap-4 cursor-pointer">
        <span>
          <span className="block type-label text-foreground/85">Show me on the leaderboard</span>
          <span className="block type-meta text-foreground/50">Other members see your name and counts.</span>
        </span>
        <Switch
          checked={me ? !me.hidden : true}
          disabled={setVisible.isPending || !me}
          onCheckedChange={(v) => setVisible.mutate(v)}
          aria-label="Show me on the leaderboard"
        />
      </label>
    </Panel>
  );
}
