import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { Screen } from '../../components/Screen';
import { useToast } from '../../components/Toast';
import { Card, SectionHeader, T, tap } from '../../components/ui';
import { FOCUS_LABEL, parseDateKey } from '../../lib/goals';
import { calendarWeeks, chartGeometry, insights, weightChange, weightSeries, workoutTotals, type CalendarDay } from '../../lib/progress';
import { displayWeight, parseWeight, weightUnit } from '../../lib/units';
import { formatSeconds } from '../../lib/warmup';
import { useStore } from '../../store';
import { ff, radius, space, useTheme } from '../../theme';

/** Weeks in the training calendar, and the most rows the lists show. */
const HISTORY_WEEKS = 26;
const WEIGHT_ROWS = 60;
const WORKOUT_ROWS = 30;

const DAY_NAMES = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDate = (key: string) => {
  const d = parseDateKey(key);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
};

function WeightChart({ points, width }: { points: { date: string; kg: number }[]; width: number }) {
  const { c } = useTheme();
  const height = 140;
  const g = useMemo(() => chartGeometry(points, width, height, 10), [points, width]);
  if (points.length === 0 || width <= 0) return <View style={{ height }} />;
  const last = g.points[g.points.length - 1];
  return (
    <Svg width={width} height={height}>
      <Defs>
        <LinearGradient id="wfill" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={c.primary} stopOpacity={0.35} />
          <Stop offset="1" stopColor={c.primary} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      {g.points.length > 1 ? <Path d={g.area} fill="url(#wfill)" /> : null}
      {g.points.length > 1 ? <Path d={g.line} stroke={c.primary} strokeWidth={3} fill="none" strokeLinejoin="round" strokeLinecap="round" /> : null}
      {g.points.length <= 31 ? g.points.map((p) => <Circle key={p.date} cx={p.x} cy={p.y} r={3} fill={c.bg} stroke={c.primary} strokeWidth={2} />) : null}
      <Circle cx={last.x} cy={last.y} r={7} fill={c.primary} />
    </Svg>
  );
}

function Heatmap({ weeks }: { weeks: CalendarDay[][] }) {
  const { c } = useTheme();
  const cell = 16;
  const gap = 4;
  const fill = (d: CalendarDay) => {
    if (d.future) return 'transparent';
    if (d.frozen && d.level === 0) return c.textDim;
    return [c.surfaceHigh, c.primarySoft, c.primaryDeep, c.primary][d.level];
  };
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap }} ref={(r) => r?.scrollToEnd({ animated: false })}>
      <View style={{ gap, marginRight: 4 }}>
        {['M', '', 'W', '', 'F', '', 'S'].map((l, i) => (
          <Text key={i} style={{ height: cell, width: 12, fontSize: 10, lineHeight: cell, color: c.textFaint, fontFamily: ff.medium }}>
            {l}
          </Text>
        ))}
      </View>
      {weeks.map((w) => (
        <View key={w[0].date} style={{ gap }}>
          {w.map((d) => (
            <View
              key={d.date}
              accessibilityLabel={`${shortDate(d.date)}${d.level === 3 ? ', every quest done' : d.level === 2 ? ', trained' : d.level === 1 ? ', some quests' : d.frozen ? ', streak freeze' : ''}`}
              style={{
                width: cell,
                height: cell,
                borderRadius: 4,
                backgroundColor: fill(d),
                borderWidth: d.today ? 2 : d.future ? 1 : 0,
                borderColor: d.today ? c.text : c.border,
              }}
            />
          ))}
        </View>
      ))}
    </ScrollView>
  );
}

export default function Progress() {
  const { state, dispatch, today } = useStore();
  const { c } = useTheme();
  const toast = useToast();
  const units = state.settings.units;
  const [draft, setDraft] = useState('');
  const [chartWidth, setChartWidth] = useState(0);

  const series = useMemo(() => weightSeries(state.weights), [state.weights]);
  const change = weightChange(series);
  const latest = series[series.length - 1];
  const totals = useMemo(() => workoutTotals(state.workouts, today), [state.workouts, today]);
  const todayDone = state.day.date === today ? Object.keys(state.day.done).length : 0;
  const weeks = useMemo(
    () =>
      calendarWeeks(
        { today, todayDone, todayTotal: state.day.total, history: state.history, workouts: state.workouts, frozen: state.freeze.used },
        HISTORY_WEEKS,
      ),
    [today, todayDone, state.day.total, state.history, state.workouts, state.freeze.used],
  );
  const ins = useMemo(() => insights({ today, todayDone, history: state.history, workouts: state.workouts }), [today, todayDone, state.history, state.workouts]);
  const recentWorkouts = useMemo(() => [...state.workouts].reverse().slice(0, WORKOUT_ROWS), [state.workouts]);
  const weightRows = useMemo(() => [...series].reverse().slice(0, WEIGHT_ROWS), [series]);

  const log = () => {
    const kg = parseWeight(draft, units);
    if (!Number.isFinite(kg) || kg < 20 || kg > 400) {
      toast(`Type your weight in ${weightUnit(units)}`, 'error');
      return;
    }
    dispatch({ type: 'logWeight', date: today, kg });
    setDraft('');
    tap('success');
    toast('Weigh-in saved', 'info');
  };

  const stats = [
    { value: totals.workouts, label: 'Workouts' },
    { value: totals.minutes, label: 'Minutes' },
    { value: totals.thisWeek, label: 'This week' },
    { value: totals.bestWeek, label: 'Best week' },
  ];

  return (
    <Screen>
      <T v="h1">Progress</T>

      <View style={[styles.stats, { backgroundColor: c.surface }]}>
        {stats.map((s, i) => (
          <View key={s.label} style={[styles.stat, i > 0 && { borderLeftWidth: 1, borderLeftColor: c.border }]}>
            <Text style={[styles.statValue, { color: c.text }]}>{s.value}</Text>
            <Text style={[styles.statLabel, { color: c.textFaint }]}>{s.label}</Text>
          </View>
        ))}
      </View>

      {/* Body weight */}
      <SectionHeader title="Body weight" />
      <Card>
        <View style={styles.weightTop}>
          <View>
            <T v="label" color="faint">
              CURRENT
            </T>
            <T v="display">
              {latest ? displayWeight(latest.kg, units) : '–'}
              <T v="h2" color="faint">
                {' '}
                {weightUnit(units)}
              </T>
            </T>
          </View>
          {series.length > 1 ? (
            <View style={[styles.change, { backgroundColor: c.surfaceHigh }]}>
              <Ionicons name={change > 0 ? 'trending-up' : change < 0 ? 'trending-down' : 'remove'} size={16} color={c.primaryText} />
              <T v="bodyStrong">
                {change > 0 ? '+' : ''}
                {displayWeight(change, units)} {weightUnit(units)}
              </T>
            </View>
          ) : null}
        </View>
        <View style={{ marginTop: space.md }} onLayout={(e) => setChartWidth(e.nativeEvent.layout.width)}>
          <WeightChart points={series} width={chartWidth} />
        </View>
        {series.length > 1 ? (
          <View style={styles.axis}>
            <T v="small" color="faint">
              {shortDate(series[0].date)}
            </T>
            <T v="small" color="faint">
              {shortDate(series[series.length - 1].date)}
            </T>
          </View>
        ) : (
          <T v="small" color="faint" center>
            Log your weight a few times to see the trend.
          </T>
        )}
        <View style={[styles.logRow, { backgroundColor: c.surfaceHigh }]}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder={`Today's weight (${weightUnit(units)})`}
            placeholderTextColor={c.textFaint}
            keyboardType="decimal-pad"
            returnKeyType="done"
            onSubmitEditing={log}
            accessibilityLabel="Today's weight"
            style={[styles.input, { color: c.text }]}
            testID="weight-input"
          />
          <Pressable onPress={log} style={[styles.logBtn, { backgroundColor: c.primary }]} accessibilityRole="button" accessibilityLabel="Save weigh-in" testID="weight-save">
            <Text style={{ color: c.onPrimary, fontFamily: ff.semibold }}>Log</Text>
          </Pressable>
        </View>
        {weightRows.length > 0 ? (
          <View style={{ marginTop: space.md }}>
            {weightRows.map((p, i) => (
              <View key={p.date} style={[styles.row, i > 0 && { borderTopWidth: 1, borderTopColor: c.border }]}>
                <T color="dim" style={{ flex: 1 }}>
                  {p.date === today ? 'Today' : shortDate(p.date)}
                </T>
                <T v="bodyStrong">
                  {displayWeight(p.kg, units)} {weightUnit(units)}
                </T>
                <Pressable
                  onPress={() => {
                    tap();
                    dispatch({ type: 'removeWeight', date: p.date });
                  }}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={`Delete weigh-in from ${shortDate(p.date)}`}
                  style={{ marginLeft: space.md }}
                >
                  <Ionicons name="close-circle" size={20} color={c.textFaint} />
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}
      </Card>

      {/* Calendar */}
      <SectionHeader
        title="Training calendar"
        right={
          <T v="small" color="faint">
            6 months
          </T>
        }
      />
      <Card>
        <Heatmap weeks={weeks} />
        <View style={styles.legend}>
          {[
            { color: c.primarySoft, label: 'Quests' },
            { color: c.primaryDeep, label: 'Trained' },
            { color: c.primary, label: 'All done' },
          ].map((l) => (
            <View key={l.label} style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: l.color }]} />
              <T v="small" color="faint">
                {l.label}
              </T>
            </View>
          ))}
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: c.textDim }]} />
            <T v="small" color="faint">
              Freeze
            </T>
          </View>
        </View>
      </Card>

      {/* Insights */}
      <SectionHeader title="Insights" />
      <View style={styles.grid}>
        <Card style={styles.tile}>
          <T v="h1">{ins.consistency}%</T>
          <T v="small" color="faint">
            Active days, last 4 weeks
          </T>
        </Card>
        <Card style={styles.tile}>
          <T v="h1">{ins.completion}%</T>
          <T v="small" color="faint">
            Sets finished per workout
          </T>
        </Card>
        <Card style={styles.tile}>
          <T v="h1">
            {ins.setsThisWeek}
            <T v="small" color={ins.setsThisWeek >= ins.setsLastWeek ? 'lime' : 'faint'}>
              {' '}
              {ins.setsThisWeek >= ins.setsLastWeek ? '▲' : '▼'} {ins.setsLastWeek}
            </T>
          </T>
          <T v="small" color="faint">
            Sets this week vs last
          </T>
        </Card>
        <Card style={styles.tile}>
          <T v="h1" lines={1}>
            {ins.favouriteDay === null ? '–' : DAY_NAMES[ins.favouriteDay].slice(0, 3)}
          </T>
          <T v="small" color="faint">
            {ins.favouriteDay === null ? 'Train to find your day' : `You train most on ${DAY_NAMES[ins.favouriteDay]}`}
          </T>
        </Card>
      </View>

      {/* Workouts */}
      <SectionHeader title="Recent workouts" />
      {recentWorkouts.length === 0 ? (
        <Card style={{ alignItems: 'center' }}>
          <Ionicons name="barbell-outline" size={28} color={c.textFaint} />
          <T color="dim" center style={{ marginTop: space.sm }}>
            No workouts yet. Your first one is waiting.
          </T>
          <Pressable onPress={() => router.push('/workout')} style={[styles.startBtn, { backgroundColor: c.primary }]} accessibilityRole="button" testID="progress-start-workout">
            <Text style={{ color: c.onPrimary, fontFamily: ff.semibold }}>Start a workout</Text>
          </Pressable>
        </Card>
      ) : (
        <Card style={{ paddingVertical: space.sm }}>
          {recentWorkouts.map((w, i) => (
            <View key={`${w.at}-${i}`} style={[styles.row, i > 0 && { borderTopWidth: 1, borderTopColor: c.border }]}>
              <View style={{ flex: 1 }}>
                <T v="bodyStrong">{FOCUS_LABEL[w.focus]}</T>
                <T v="small" color="faint">
                  {w.date === today ? 'Today' : shortDate(w.date)} · {formatSeconds(w.seconds)}
                </T>
              </View>
              <T v="bodyStrong" color={w.sets >= w.totalSets ? 'lime' : undefined}>
                {w.sets}/{w.totalSets} sets
              </T>
            </View>
          ))}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', borderRadius: radius.lg, paddingVertical: space.lg, marginTop: space.lg },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { fontSize: 22, fontFamily: ff.semibold, letterSpacing: -0.5 },
  statLabel: { fontSize: 12, fontFamily: ff.medium, marginTop: 2 },
  weightTop: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  change: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 34, borderRadius: radius.pill },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 },
  logRow: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.pill, marginTop: space.lg, paddingLeft: space.lg, padding: 4 },
  input: { flex: 1, fontFamily: ff.medium, fontSize: 16, paddingVertical: 10, minWidth: 0 },
  logBtn: { height: 44, paddingHorizontal: space.xl, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.md },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginTop: space.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 12, height: 12, borderRadius: 3 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { width: '48.5%', flexGrow: 1, flexBasis: '45%' },
  startBtn: { marginTop: space.md, height: 44, paddingHorizontal: space.xl, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
