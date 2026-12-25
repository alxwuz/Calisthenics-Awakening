// App state and reducer. Pure: no React Native imports, every date comes in through the action.
import { BADGES } from './badges';
import type { CustomGoal, DailyGoal, DayFocus } from './goals';
import { addDays, chestXp, cleanSchedule, DEFAULT_SCHEDULE } from './goals';
import type { Profile } from './profile';
import { canCompleteNextStage, canUndoLastStage, SKILL_BY_ID, stagesDone, type SkillProgress } from './skills';
import type { Units } from './units';
import type { WorkoutLog } from './workouts';
import { levelFromXp } from './xp';

export interface XpEvent {
  at: number;
  label: string;
  xp: number;
}

export interface DayState {
  date: string;
  /** goal id -> EXP that was awarded for it, so unticking takes back exactly that. */
  done: Record<string, number>;
  /** EXP from the daily chest, 0 while unopened. */
  chest: number;
  total: number;
}

export type ThemeMode = 'system' | 'dark' | 'light';
export type AccentId = 'lime' | 'cyan' | 'ember' | 'violet' | 'rose' | 'gold';
export const ACCENT_IDS: AccentId[] = ['lime', 'cyan', 'ember', 'violet', 'rose', 'gold'];

export interface Reminder {
  on: boolean;
  hour: number;
  minute: number;
}

export interface Settings {
  theme: ThemeMode;
  accent: AccentId;
  haptics: boolean;
  /** Turns off tilt parallax, confetti and looping motion. */
  reduceMotion: boolean;
  units: Units;
  /** Rest between sets in the guided workout. */
  restSeconds: number;
  reminder: Reminder;
  /** Training focus per weekday, Sunday = 0. */
  schedule: DayFocus[];
}

export interface StreakFreeze {
  stock: number;
  /** Date the stock was last topped up. */
  refilledAt: string;
  /** Days a freeze kept the streak alive. */
  used: string[];
}

export interface AppState {
  version: 3;
  profile: Profile | null;
  xp: number;
  progress: SkillProgress;
  day: DayState;
  history: Record<string, { done: number; total: number }>;
  custom: CustomGoal[];
  warmups: number;
  questsDone: number;
  chests: number;
  bestStreak: number;
  log: XpEvent[];
  /** Highest level the user has already been congratulated for. */
  seenLevel: number;
  /** badge id -> time it was earned. */
  badges: Record<string, number>;
  /** Badges the user has already seen the celebration for. */
  seenBadges: string[];
  settings: Settings;
  /** date -> body weight in kg. */
  weights: Record<string, number>;
  workouts: WorkoutLog[];
  freeze: StreakFreeze;
}

export const STORAGE_KEY = 'calisthenics-awakening/state/v1';

export const REST_OPTIONS = [30, 45, 60, 90, 120];

export const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  accent: 'lime',
  haptics: true,
  reduceMotion: false,
  units: 'metric',
  restSeconds: 60,
  reminder: { on: false, hour: 18, minute: 0 },
  schedule: [...DEFAULT_SCHEDULE],
};

const LOG_LIMIT = 40;
const WORKOUT_LIMIT = 400;
const WEIGHT_LIMIT = 400;
const FREEZE_LOG_LIMIT = 60;

/** Streak freeze stock: at most this many, one more every 7 days. */
export const FREEZE_MAX = 2;
const FREEZE_REFILL_DAYS = 7;

export function initialState(today: string): AppState {
  return {
    version: 3,
    profile: null,
    xp: 0,
    progress: {},
    day: { date: today, done: {}, chest: 0, total: 0 },
    history: {},
    custom: [],
    warmups: 0,
    questsDone: 0,
    chests: 0,
    bestStreak: 0,
    log: [],
    seenLevel: 1,
    badges: {},
    seenBadges: [],
    settings: { ...DEFAULT_SETTINGS, reminder: { ...DEFAULT_SETTINGS.reminder }, schedule: [...DEFAULT_SCHEDULE] },
    weights: {},
    workouts: [],
    freeze: { stock: FREEZE_MAX, refilledAt: today, used: [] },
  };
}

export type Action =
  | { type: 'hydrate'; state: AppState }
  | { type: 'rollover'; today: string }
  | { type: 'setProfile'; profile: Profile; today: string }
  | { type: 'toggleGoal'; goal: DailyGoal; goals: DailyGoal[]; today: string; now: number }
  | { type: 'completeWarmup'; goals: DailyGoal[]; today: string; now: number }
  | { type: 'completeWorkout'; log: WorkoutLog; goals: DailyGoal[]; today: string; now: number }
  | { type: 'claimChest'; goals: DailyGoal[]; today: string; now: number }
  | { type: 'completeStage'; skillId: string; now: number }
  | { type: 'undoStage'; skillId: string; now: number }
  | { type: 'addCustom'; id: string; title: string }
  | { type: 'removeCustom'; id: string; goals: DailyGoal[]; today: string; now: number }
  | { type: 'syncTotal'; total: number }
  | { type: 'logWeight'; date: string; kg: number }
  | { type: 'removeWeight'; date: string }
  | { type: 'ackLevel' }
  | { type: 'ackBadge'; id: string }
  | { type: 'setTheme'; theme: ThemeMode }
  | { type: 'setHaptics'; on: boolean }
  | { type: 'setSettings'; settings: Partial<Settings> }
  | { type: 'restore'; state: AppState }
  | { type: 'reset'; today: string };

function addXp(state: AppState, xp: number, label: string, now: number): AppState {
  const log = xp === 0 ? state.log : [{ at: now, label, xp }, ...state.log].slice(0, LOG_LIMIT);
  return { ...state, xp: Math.max(0, state.xp + xp), log };
}

const isActive = (d: { done: number } | undefined) => !!d && d.done > 0;

function ymd(key: string): [number, number, number] {
  const [y, m, d] = key.split('-').map(Number);
  return [y, m - 1, d];
}
const daysBetween = (from: string, to: string) => Math.round((Date.UTC(...ymd(to)) - Date.UTC(...ymd(from))) / 86_400_000);

/** Tops up streak freezes: one every 7 days, up to the maximum. */
export function refillFreezes(state: AppState, today: string): AppState {
  const { freeze } = state;
  const weeks = Math.floor(daysBetween(freeze.refilledAt, today) / FREEZE_REFILL_DAYS);
  if (weeks <= 0) return state;
  const stock = Math.min(FREEZE_MAX, freeze.stock + weeks);
  return { ...state, freeze: { ...freeze, stock, refilledAt: addDays(freeze.refilledAt, weeks * FREEZE_REFILL_DAYS) } };
}

/**
 * Spends streak freezes on missed days from `from` up to yesterday, as long as there is a streak
 * to protect. Stops at the first day it can't cover, because the streak is broken from there on.
 */
export function freezeMissedDays(state: AppState, from: string, today: string): AppState {
  if (state.freeze.stock <= 0) return state;
  let { stock, used } = state.freeze;
  const usedSet = new Set(used);
  for (let d = from; d < today; d = addDays(d, 1)) {
    if (isActive(state.history[d]) || usedSet.has(d)) continue;
    const prev = addDays(d, -1);
    const alive = isActive(state.history[prev]) || usedSet.has(prev);
    if (!alive || stock <= 0) break;
    usedSet.add(d);
    used = [...used, d];
    stock--;
  }
  if (used === state.freeze.used) return state;
  return { ...state, freeze: { ...state.freeze, stock, used: used.slice(-FREEZE_LOG_LIMIT) } };
}

export function rollover(state: AppState, today: string): AppState {
  if (state.day.date === today) return state;
  const { day } = state;
  const history = { ...state.history };
  if (day.total > 0 || Object.keys(day.done).length > 0) {
    history[day.date] = { done: Object.keys(day.done).length, total: day.total };
  }
  let next: AppState = { ...state, history, day: { date: today, done: {}, chest: 0, total: 0 } };
  if (day.date < today) {
    next = refillFreezes(next, today);
    next = freezeMissedDays(next, day.date, today);
  }
  return next;
}

/** Days in a row with at least one quest done. Today counts once something is ticked; frozen days bridge the gap. */
export function streak(state: AppState): number {
  let count = Object.keys(state.day.done).length > 0 ? 1 : 0;
  const frozen = new Set(state.freeze.used);
  let key = addDays(state.day.date, -1);
  for (let guard = 0; guard < 5000; guard++) {
    if (isActive(state.history[key])) count++;
    else if (!frozen.has(key)) break;
    key = addDays(key, -1);
  }
  return count;
}

/** Last 7 days ending today, for the streak strip. */
export function weekStrip(state: AppState): { date: string; active: boolean; perfect: boolean; today: boolean; frozen: boolean }[] {
  const frozen = new Set(state.freeze.used);
  const out = [];
  for (let i = 6; i >= 0; i--) {
    const date = addDays(state.day.date, -i);
    if (i === 0) {
      const done = Object.keys(state.day.done).length;
      out.push({ date, active: done > 0, perfect: state.day.total > 0 && done >= state.day.total, today: true, frozen: false });
    } else {
      const h = state.history[date];
      out.push({ date, active: isActive(h), perfect: !!h && h.total > 0 && h.done >= h.total, today: false, frozen: frozen.has(date) });
    }
  }
  return out;
}

/** Keeps best streak and earned badges in sync after every change. */
function settle(state: AppState, now: number): AppState {
  const bestStreak = Math.max(state.bestStreak, streak(state));
  let next = bestStreak === state.bestStreak ? state : { ...state, bestStreak };
  const input = {
    xp: next.xp,
    progress: next.progress,
    warmups: next.warmups,
    questsDone: next.questsDone,
    chests: next.chests,
    bestStreak,
    workouts: next.workouts.length,
    weighIns: Object.keys(next.weights).length,
  };
  let badges = next.badges;
  for (const b of BADGES) {
    if (!(b.id in badges) && b.check(input)) badges = { ...badges, [b.id]: now };
  }
  if (badges !== next.badges) next = { ...next, badges };
  return next;
}

/** Marks a daily quest done (once) and pays its EXP. */
function markGoal(state: AppState, goal: DailyGoal | undefined, label: string, now: number): AppState {
  if (!goal || goal.id in state.day.done) return state;
  const next = { ...state, questsDone: state.questsDone + 1, day: { ...state.day, done: { ...state.day.done, [goal.id]: goal.xp } } };
  return addXp(next, goal.xp, label, now);
}

function cleanReminder(raw: unknown): Reminder {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Reminder>;
  const int = (v: unknown, d: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : d);
  return { on: r.on === true, hour: int(r.hour, DEFAULT_SETTINGS.reminder.hour, 23), minute: int(r.minute, 0, 59) };
}

const cleanRest = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(300, Math.round(v))) : DEFAULT_SETTINGS.restSeconds);

function cleanSettingsPatch(current: Settings, patch: Partial<Settings>): Settings {
  const next = { ...current };
  if (patch.theme === 'dark' || patch.theme === 'light' || patch.theme === 'system') next.theme = patch.theme;
  if (patch.accent && ACCENT_IDS.includes(patch.accent)) next.accent = patch.accent;
  if (typeof patch.haptics === 'boolean') next.haptics = patch.haptics;
  if (typeof patch.reduceMotion === 'boolean') next.reduceMotion = patch.reduceMotion;
  if (patch.units === 'metric' || patch.units === 'imperial') next.units = patch.units;
  if (typeof patch.restSeconds === 'number') next.restSeconds = cleanRest(patch.restSeconds);
  if (patch.reminder) next.reminder = cleanReminder(patch.reminder);
  if (patch.schedule) next.schedule = cleanSchedule(patch.schedule);
  return next;
}

function core(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'hydrate':
    case 'restore':
      return action.state;
    case 'rollover':
      return rollover(state, action.today);
    case 'setProfile': {
      const next = { ...state, profile: action.profile };
      // The body weight in the profile is also a weigh-in, so the chart starts from day one.
      const prev = state.profile?.weightKg;
      if (prev === action.profile.weightKg && Object.keys(state.weights).length > 0) return next;
      return { ...next, weights: { ...state.weights, [action.today]: action.profile.weightKg } };
    }
    case 'toggleGoal': {
      let next = rollover(state, action.today);
      const { goal } = action;
      const done = { ...next.day.done };
      if (goal.id in done) {
        const xp = done[goal.id];
        delete done[goal.id];
        next = { ...next, questsDone: Math.max(0, next.questsDone - 1), day: { ...next.day, done, total: action.goals.length } };
        return addXp(next, -xp, `Unticked: ${goal.title}`, action.now);
      }
      done[goal.id] = goal.xp;
      next = { ...next, questsDone: next.questsDone + 1, day: { ...next.day, done, total: action.goals.length } };
      return addXp(next, goal.xp, goal.title, action.now);
    }
    case 'completeWarmup': {
      let next = rollover(state, action.today);
      next = { ...next, warmups: next.warmups + 1, day: { ...next.day, total: action.goals.length } };
      return markGoal(next, action.goals.find((g) => g.kind === 'warmup'), 'Warm-up complete', action.now);
    }
    case 'completeWorkout': {
      let next = rollover(state, action.today);
      const log = { ...action.log, date: action.today };
      next = { ...next, workouts: [...next.workouts, log].slice(-WORKOUT_LIMIT), day: { ...next.day, total: action.goals.length } };
      // Only a workout that was at least half finished counts as the day's training quest.
      if (log.totalSets > 0 && log.sets / log.totalSets >= 0.5) {
        next = markGoal(next, action.goals.find((g) => g.kind === 'train'), 'Workout complete', action.now);
      }
      return next;
    }
    case 'claimChest': {
      const next = rollover(state, action.today);
      const allDone = action.goals.length > 0 && action.goals.every((g) => g.id in next.day.done);
      if (!allDone || next.day.chest > 0) return next;
      const xp = chestXp(action.today);
      return addXp({ ...next, chests: next.chests + 1, day: { ...next.day, chest: xp, total: action.goals.length } }, xp, 'Daily chest', action.now);
    }
    case 'completeStage': {
      const check = canCompleteNextStage(state.progress, action.skillId);
      if (!check.ok) return state;
      const skill = SKILL_BY_ID[action.skillId];
      const done = stagesDone(state.progress, action.skillId);
      const next = { ...state, progress: { ...state.progress, [action.skillId]: done + 1 } };
      const label = check.mastered ? `Mastered ${skill.name}` : `${skill.name}: ${skill.stages[done].name}`;
      return addXp(next, check.xp, label, action.now);
    }
    case 'undoStage': {
      const check = canUndoLastStage(state.progress, action.skillId);
      if (!check.ok) return state;
      const skill = SKILL_BY_ID[action.skillId];
      const done = stagesDone(state.progress, action.skillId);
      const progress = { ...state.progress, [action.skillId]: done - 1 };
      if (progress[action.skillId] === 0) delete progress[action.skillId];
      return addXp({ ...state, progress }, -check.xp, `Unticked ${skill.name} stage`, action.now);
    }
    case 'addCustom': {
      const title = action.title.trim().slice(0, 40);
      if (!title || state.custom.length >= 8) return state;
      return { ...state, custom: [...state.custom, { id: action.id, title }] };
    }
    case 'removeCustom': {
      let next = rollover(state, action.today);
      const goalId = `custom:${action.id}`;
      next = { ...next, custom: next.custom.filter((c) => c.id !== action.id) };
      if (goalId in next.day.done) {
        const xp = next.day.done[goalId];
        const done = { ...next.day.done };
        delete done[goalId];
        next = addXp({ ...next, questsDone: Math.max(0, next.questsDone - 1), day: { ...next.day, done } }, -xp, 'Removed quest', action.now);
      }
      return { ...next, day: { ...next.day, total: action.goals.filter((g) => g.id !== goalId).length } };
    }
    case 'syncTotal': {
      const total = Math.max(0, Math.floor(action.total));
      return total === state.day.total ? state : { ...state, day: { ...state.day, total } };
    }
    case 'logWeight': {
      if (!Number.isFinite(action.kg) || action.kg < 20 || action.kg > 400 || !/^\d{4}-\d{2}-\d{2}$/.test(action.date)) return state;
      const kg = Math.round(action.kg * 10) / 10;
      const entries = Object.entries({ ...state.weights, [action.date]: kg }).sort(([a], [b]) => (a < b ? -1 : 1));
      const weights = Object.fromEntries(entries.slice(-WEIGHT_LIMIT));
      const latest = entries[entries.length - 1][0] === action.date;
      // The newest weigh-in drives the diet plan.
      const profile = latest && state.profile ? { ...state.profile, weightKg: kg } : state.profile;
      return { ...state, weights, profile };
    }
    case 'removeWeight': {
      if (!(action.date in state.weights)) return state;
      const weights = { ...state.weights };
      delete weights[action.date];
      return { ...state, weights };
    }
    case 'ackLevel':
      return { ...state, seenLevel: Math.max(state.seenLevel, levelFromXp(state.xp).level) };
    case 'ackBadge':
      return state.seenBadges.includes(action.id) ? state : { ...state, seenBadges: [...state.seenBadges, action.id] };
    case 'setTheme':
      return { ...state, settings: { ...state.settings, theme: action.theme } };
    case 'setHaptics':
      return { ...state, settings: { ...state.settings, haptics: action.on } };
    case 'setSettings':
      return { ...state, settings: cleanSettingsPatch(state.settings, action.settings) };
    case 'reset': {
      const fresh = initialState(action.today);
      return { ...fresh, profile: state.profile, settings: state.settings };
    }
    default:
      return state;
  }
}

export function reducer(state: AppState, action: Action): AppState {
  const next = core(state, action);
  if (next === state || action.type === 'hydrate' || action.type === 'restore' || action.type === 'ackBadge' || action.type === 'ackLevel') return next;
  const now = 'now' in action ? action.now : Date.now();
  return settle(next, now);
}

/** The next badge celebration to show, if any. */
export function pendingBadge(state: AppState): string | null {
  return Object.keys(state.badges).find((id) => !state.seenBadges.includes(id)) ?? null;
}

function cleanSettings(raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Partial<Settings>;
  const theme: ThemeMode = r.theme === 'light' || r.theme === 'system' ? r.theme : 'dark';
  const accent: AccentId = r.accent && ACCENT_IDS.includes(r.accent) ? r.accent : 'lime';
  return {
    theme,
    accent,
    haptics: r.haptics !== false,
    reduceMotion: r.reduceMotion === true,
    units: r.units === 'imperial' ? 'imperial' : 'metric',
    restSeconds: cleanRest(r.restSeconds),
    reminder: cleanReminder(r.reminder),
    schedule: cleanSchedule(r.schedule),
  };
}

/** Makes sure data loaded from storage has every field, so old or partial saves never crash the app. */
export function sanitize(raw: unknown, today: string): AppState {
  const base = initialState(today);
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<Omit<AppState, 'version'>> & { version?: number; day?: Partial<DayState> & { bonus?: number }; pro?: { active?: boolean } };
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const obj = <T,>(v: unknown, d: T): T => (v && typeof v === 'object' && !Array.isArray(v) ? (v as T) : d);
  const dateRe = /^\d{4}-\d{2}-\d{2}$/;
  const progress: SkillProgress = {};
  for (const [k, v] of Object.entries(obj(r.progress, {} as Record<string, unknown>))) {
    if (SKILL_BY_ID[k] && typeof v === 'number' && v > 0) progress[k] = Math.min(Math.floor(v), SKILL_BY_ID[k].stages.length);
  }
  const day: DayState =
    r.day && typeof r.day.date === 'string' && dateRe.test(r.day.date)
      ? { date: r.day.date, done: obj(r.day.done, {}), chest: num(r.day.chest, num(r.day.bonus, 0)), total: num(r.day.total, 0) }
      : base.day;
  const weights: Record<string, number> = {};
  for (const [d, kg] of Object.entries(obj(r.weights, {} as Record<string, unknown>))) {
    if (dateRe.test(d) && typeof kg === 'number' && Number.isFinite(kg) && kg > 0) weights[d] = kg;
  }
  const workouts: WorkoutLog[] = Array.isArray(r.workouts)
    ? r.workouts
        .filter((w): w is WorkoutLog => !!w && typeof w === 'object' && typeof w.date === 'string' && dateRe.test(w.date))
        .map((w) => ({
          date: w.date,
          focus: (['push', 'pull', 'legs', 'rest'] as const).includes(w.focus) ? w.focus : 'push',
          sets: Math.max(0, num(w.sets, 0)),
          totalSets: Math.max(0, num(w.totalSets, 0)),
          seconds: Math.max(0, num(w.seconds, 0)),
          at: num(w.at, 0),
        }))
        .slice(-WORKOUT_LIMIT)
    : [];
  // Freezes were once a paid extra. Saves that never had them start with a full stock.
  const hadFreezes = !!r.freeze && (!r.pro || r.pro.active === true);
  const f = obj(r.freeze, {} as Partial<StreakFreeze>);
  const freeze: StreakFreeze = {
    stock: Math.max(0, Math.min(FREEZE_MAX, Math.floor(hadFreezes ? num(f.stock, FREEZE_MAX) : FREEZE_MAX))),
    refilledAt: hadFreezes && typeof f.refilledAt === 'string' && dateRe.test(f.refilledAt) ? f.refilledAt : today,
    used: Array.isArray(f.used) ? f.used.filter((d) => typeof d === 'string' && dateRe.test(d)).slice(-FREEZE_LOG_LIMIT) : [],
  };
  const state: AppState = {
    version: 3,
    profile: obj(r.profile, null as Profile | null),
    xp: Math.max(0, num(r.xp, 0)),
    progress,
    day,
    history: obj(r.history, {}),
    custom: Array.isArray(r.custom) ? r.custom.filter((c) => c && typeof c.id === 'string' && typeof c.title === 'string') : [],
    warmups: num(r.warmups, 0),
    questsDone: num(r.questsDone, 0),
    chests: num(r.chests, 0),
    bestStreak: num(r.bestStreak, 0),
    log: Array.isArray(r.log) ? r.log.slice(0, LOG_LIMIT) : [],
    seenLevel: num(r.seenLevel, 1),
    badges: obj(r.badges, {}),
    seenBadges: Array.isArray(r.seenBadges) ? r.seenBadges.filter((x) => typeof x === 'string') : [],
    settings: cleanSettings(r.settings),
    weights,
    workouts,
    freeze,
  };
  const settled = settle(rollover(state, today), Date.now());
  // Saves before v3 had fewer badges: grant new ones quietly instead of a burst of celebrations.
  return r.version === 3 ? settled : { ...settled, seenBadges: Object.keys(settled.badges) };
}
