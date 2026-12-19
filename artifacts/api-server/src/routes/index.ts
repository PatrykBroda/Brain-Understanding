import { Router, type IRouter } from "express";
import healthRouter from "./health";
import crashlogRouter from "./crashlog";
import coachRouter from "./coach";
import fighterRouter from "./fighter";
import conversationRouter from "./conversation";
import calibrationRouter from "./calibration";
import memoryRouter from "./memory";
import attachmentsRouter from "./attachments";
import plannerRouter from "./planner";
import analysisRouter from "./analysis";
import reportRouter from "./report";
import competitionRouter from "./competition";
import checkinRouter from "./checkin";
import injuryRouter from "./injury";
import todayRouter from "./today";
import billingRouter from "./billing";
import accountRouter from "./account";
import { googlePublicRouter, googleRouter } from "./google";
import authRouter from "./auth";
import passwordResetRouter from "./passwordReset";
import privacyRouter from "./privacy";
import aiConsentRouter from "./aiConsent";
import onboardingRouter from "./onboarding";
import pushRouter from "./push";
import gymRouter from "./gym";
import gymMissionsRouter from "./gymMissions";
import juniorRouter, { juniorPublicRouter } from "./junior";
import { requireAuth } from "../middlewares/authMiddleware";
import { restrictJuniorAccounts } from "../middlewares/juniorRestrict";
import { attachTimezone } from "../middlewares/timezone";
import { requireCurrentAiConsent } from "../lib/aiConsent";

const router: IRouter = Router();

// public — no auth required
router.use(healthRouter);
// Mobile crash + startup reports — no auth so they fire even before auth loads.
router.use(crashlogRouter);
// Custom auth routes — register, login, logout, me
router.use(authRouter);
router.use(passwordResetRouter);
router.use(privacyRouter);
// Junior account setup from a parent's code (flag-gated inside; no login yet).
router.use(juniorPublicRouter);
// Google OAuth callback — Google arrives with no session; identity is
// recovered from the signed `state`, so this MUST stay public.
router.use(googlePublicRouter);

// everything below requires a valid JWT
router.use(requireAuth);
// A junior login may only reach /junior/junior-me (and is blocked while paused). Everything else: 403.
router.use(restrictJuniorAccounts);
router.use(attachTimezone);

// These authenticated routes must remain reachable without current consent:
// users need to be able to read/update consent and permanently delete their
// account. Auth/sign-out and legal pages are mounted above requireAuth.
router.use(aiConsentRouter);
router.use(accountRouter);
// Funnel tracking + admin funnel read: also reachable before consent so sign-up
// problems around the consent step are measurable.
router.use(onboardingRouter);
// Push registration/preferences stay reachable without AI consent so opting out always works.
router.use(pushRouter);
// Gyms (join code, leaderboard, chat, branding) never touch the AI provider, so no consent gate.
router.use(gymRouter);
// Gym missions (owner-set weekly missions): no AI provider either.
router.use(gymMissionsRouter);
// Junior Portal pilot (parent / coach / gym admin). Flag-gated inside; no AI consent needed.
router.use(juniorRouter);

// All other authenticated FRAME use requires the current disclosure. Keep the
// immediate provider-boundary checks in the individual AI services as well.
router.use(requireCurrentAiConsent);

router.use(fighterRouter);
router.use(conversationRouter);
router.use(calibrationRouter);
router.use(memoryRouter);
router.use(attachmentsRouter);
router.use(plannerRouter);
router.use(analysisRouter);
router.use(reportRouter);
router.use(competitionRouter);
router.use(checkinRouter);
router.use(injuryRouter);
router.use(todayRouter);
router.use(billingRouter);
router.use(googleRouter);
router.use(coachRouter);

export default router;
