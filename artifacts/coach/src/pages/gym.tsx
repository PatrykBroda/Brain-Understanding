import { useState } from "react";
import { Link } from "wouter";
import { ChevronLeft, LogOut } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useGymActions, useGymChat, useMyGym } from "@/hooks/use-gym";
import { GymError, formatCode, type Gym, type GymRole } from "@/lib/gym";
import { NoGym } from "@/components/gym/no-gym";
import { GymHeader } from "@/components/gym/gym-header";
import { OverviewPanel } from "@/components/gym/overview-panel";
import { ChatPanel } from "@/components/gym/chat-panel";
import { LeaderboardPanel } from "@/components/gym/leaderboard-panel";
import { ManagePanel } from "@/components/gym/manage-panel";
import { Btn, ConfirmAction, ErrorLine, SkeletonBlock } from "@/components/gym/primitives";

type Tab = "overview" | "chat" | "leaderboard" | "members";

const TRIGGER =
  "relative h-11 px-0 mr-6 last:mr-0 rounded-none bg-transparent type-label font-medium text-foreground/55 hover:text-foreground/85 " +
  "data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-foreground " +
  "after:absolute after:left-0 after:right-0 after:-bottom-px after:h-[2px] after:bg-transparent data-[state=active]:after:bg-primary " +
  "focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:underline";

function LeaveGym({ gym, role }: { gym: Gym; role: GymRole }) {
  const { leave } = useGymActions();
  const err = leave.error instanceof GymError ? leave.error.message : leave.error ? "Couldn't leave. Try again." : null;
  return (
    <div className="mt-12 pt-6 border-t border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div>
        <div className="type-label text-foreground/75">Leave {gym.name}</div>
        <div className="type-meta text-foreground/45">
          {role === "owner" && gym.code
            ? `You stay the owner. Rejoin any time with code ${formatCode(gym.code)}.`
            : "You can rejoin later with the gym's code."}
        </div>
      </div>
      <ConfirmAction
        title={`Leave ${gym.name}?`}
        description={
          role === "owner" && gym.code
            ? `You'll lose the chat and leaderboard until you rejoin. You remain the owner; rejoin with code ${formatCode(gym.code)}.`
            : "You'll lose access to the chat and leaderboard. You can rejoin with the gym's code."
        }
        confirmLabel="Leave gym"
        onConfirm={() => leave.mutate()}
        trigger={
          <Btn variant="danger" size="sm" disabled={leave.isPending}>
            <LogOut className="w-3.5 h-3.5" />
            {leave.isPending ? "Leaving…" : "Leave gym"}
          </Btn>
        }
      />
      {err && <ErrorLine>{err}</ErrorLine>}
    </div>
  );
}

function InGym({ gym, role }: { gym: Gym; role: GymRole }) {
  const [tab, setTab] = useState<Tab>("overview");
  // One chat poller for the whole page: Overview's preview and the Chat tab share it.
  const chat = useGymChat(true);
  const manage = gym.canManage;
  return (
    <>
      <GymHeader gym={gym} role={role} />
      <Tabs value={tab === "members" && !manage ? "overview" : tab} onValueChange={(v) => setTab(v as Tab)} className="mt-6">
        <TabsList className="w-full h-auto justify-start rounded-none bg-transparent p-0 border-b border-white/[0.08] overflow-x-auto">
          <TabsTrigger value="overview" className={TRIGGER}>Overview</TabsTrigger>
          <TabsTrigger value="chat" className={TRIGGER}>Chat</TabsTrigger>
          <TabsTrigger value="leaderboard" className={TRIGGER}>Leaderboard</TabsTrigger>
          {manage && <TabsTrigger value="members" className={TRIGGER}>Members</TabsTrigger>}
        </TabsList>
        <TabsContent value="overview" className="mt-6">
          <OverviewPanel gym={gym} chat={chat} go={setTab} />
        </TabsContent>
        <TabsContent value="chat" className="mt-6">
          <ChatPanel chat={chat} />
        </TabsContent>
        <TabsContent value="leaderboard" className="mt-6">
          <LeaderboardPanel />
        </TabsContent>
        {manage && (
          <TabsContent value="members" className="mt-6">
            <ManagePanel gym={gym} />
          </TabsContent>
        )}
      </Tabs>
      <LeaveGym gym={gym} role={role} />
    </>
  );
}

export default function GymPage() {
  const state = useMyGym();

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
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-9">
          {/* "In a gym" is decided from the server only. Never render the join form while loading or on error. */}
          {state.status === "loading" ? (
            <div aria-busy className="space-y-4">
              <SkeletonBlock className="h-[108px]" />
              <SkeletonBlock className="h-11" />
              <div className="grid gap-4 md:grid-cols-2">
                <SkeletonBlock className="h-44" />
                <SkeletonBlock className="h-44" />
              </div>
            </div>
          ) : state.status === "error" ? (
            <div role="alert" className="border border-destructive/40 bg-destructive/10 p-6 text-center space-y-3">
              <div className="type-label font-medium text-destructive/90">Couldn't load your gym</div>
              <p className="type-caption text-foreground/70">{state.message}</p>
              <Btn size="sm" onClick={() => void state.refetch()} disabled={state.isFetching}>
                {state.isFetching ? "Retrying…" : "Try again"}
              </Btn>
            </div>
          ) : state.status === "none" ? (
            <NoGym />
          ) : (
            <InGym key={state.gym.id} gym={state.gym} role={state.role} />
          )}
        </div>
      </main>
    </div>
  );
}
