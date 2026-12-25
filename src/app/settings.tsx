import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Screen } from '../components/Screen';
import { useToast } from '../components/Toast';
import { Button, Card, Chip, IconButton, IconDisc, Segmented, T, tap, type IconName } from '../components/ui';
import { exportBackup, parseBackup } from '../lib/backup';
import { FOCUS_ORDER, type DayFocus } from '../lib/goals';
import { formatClock } from '../lib/reminders';
import { ACCENT_IDS, REST_OPTIONS, type AccentId, type Settings as AppSettings, type ThemeMode } from '../lib/state';
import { formatHeight, formatWeight, type Units } from '../lib/units';
import { useStore } from '../store';
import { ACCENTS, ff, radius, space, useTheme } from '../theme';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const FOCUS_SHORT: Record<DayFocus, string> = { push: 'Push', pull: 'Pull', legs: 'Legs', rest: 'Rest' };
const VERSION = Constants.expoConfig?.version ?? '';

function Label({ children, style }: { children: React.ReactNode; style?: object }) {
  return (
    <T v="label" color="faint" style={style}>
      {String(children).toUpperCase()}
    </T>
  );
}

function SwitchRow({ icon, title, detail, value, onChange, testID }: { icon: IconName; title: string; detail?: string; value: boolean; onChange: (v: boolean) => void; testID?: string }) {
  const { c } = useTheme();
  return (
    <View style={styles.row}>
      <IconDisc icon={icon} size={40} />
      <View style={{ flex: 1, marginLeft: space.md }}>
        <T v="bodyStrong">{title}</T>
        {detail ? (
          <T v="small" color="faint">
            {detail}
          </T>
        ) : null}
      </View>
      <Switch
        testID={testID}
        value={value}
        onValueChange={(v) => {
          tap();
          onChange(v);
        }}
        trackColor={{ true: c.primary, false: c.muted }}
        thumbColor={value ? c.onPrimary : '#FFFFFF'}
        accessibilityLabel={title}
      />
    </View>
  );
}

function Stepper({ label, value, onMinus, onPlus }: { label: string; value: string; onMinus: () => void; onPlus: () => void }) {
  const { c } = useTheme();
  const btn = (icon: IconName, onPress: () => void, a11y: string) => (
    <Pressable
      onPress={() => {
        tap();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      hitSlop={6}
      style={({ pressed }) => [styles.stepBtn, { backgroundColor: c.surfaceHigh }, pressed && { opacity: 0.6 }]}
    >
      <Ionicons name={icon} size={18} color={c.text} />
    </Pressable>
  );
  return (
    <View style={styles.stepper}>
      {btn('remove', onMinus, `Earlier ${label}`)}
      <Text style={[styles.stepValue, { color: c.text }]} accessibilityLabel={`${label} ${value}`}>
        {value}
      </Text>
      {btn('add', onPlus, `Later ${label}`)}
    </View>
  );
}

export default function Settings() {
  const { state, dispatch, today } = useStore();
  const { c } = useTheme();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const [backupText, setBackupText] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState('');
  const s = state.settings;
  const set = (patch: Partial<AppSettings>) => dispatch({ type: 'setSettings', settings: patch });
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const units = s.units;

  const reminderLabel = useMemo(() => formatClock(s.reminder.hour, s.reminder.minute), [s.reminder.hour, s.reminder.minute]);
  const shiftReminder = (minutes: number) => {
    const total = (s.reminder.hour * 60 + s.reminder.minute + minutes + 24 * 60) % (24 * 60);
    set({ reminder: { ...s.reminder, hour: Math.floor(total / 60), minute: total % 60 } });
  };

  const pickAccent = (id: AccentId) => {
    tap('success');
    set({ accent: id });
  };

  const exportNow = async () => {
    const text = exportBackup(state, Date.now());
    setBackupText(text);
    if (Platform.OS === 'web') return;
    try {
      await Share.share({ message: text, title: 'Calisthenics Awakening backup' });
    } catch {
      // The text box below still has the backup to copy.
    }
  };

  const importNow = () => {
    const r = parseBackup(importText, today);
    if (!r.ok) {
      setImportError(r.error);
      return;
    }
    dispatch({ type: 'restore', state: r.state });
    setImporting(false);
    setImportText('');
    setImportError('');
    tap('success');
    toast('Progress restored', 'xp');
  };

  return (
    <Screen>
      <View style={styles.top}>
        <IconButton icon="chevron-back" label="Back" onPress={back} />
        <T v="h1" style={{ marginLeft: space.md }}>
          Settings
        </T>
      </View>

      <Label style={styles.section}>Appearance</Label>
      <Segmented<ThemeMode>
        options={[
          { value: 'dark', label: 'Dark', icon: 'moon' },
          { value: 'light', label: 'Light', icon: 'sunny' },
          { value: 'system', label: 'System', icon: 'phone-portrait' },
        ]}
        value={s.theme}
        onChange={(theme) => dispatch({ type: 'setTheme', theme })}
        testIDPrefix="theme"
      />
      <Card style={{ marginTop: space.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <T v="bodyStrong">Accent colour</T>
          <T v="small" color="faint">
            {ACCENTS[s.accent].name}
          </T>
        </View>
        <View style={styles.swatches}>
          {ACCENT_IDS.map((id) => {
            const active = s.accent === id;
            return (
              <Pressable
                key={id}
                testID={`accent-${id}`}
                onPress={() => pickAccent(id)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                accessibilityLabel={ACCENTS[id].name}
                style={[styles.swatchRing, { borderColor: active ? c.text : 'transparent' }]}
              >
                <View style={[styles.swatch, { backgroundColor: ACCENTS[id].fill }]}>
                  {active ? <Ionicons name="checkmark" size={18} color="#0A0A0A" /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      </Card>

      <Label style={styles.section}>Workouts</Label>
      <Card>
        <T v="bodyStrong">Rest between sets</T>
        <View style={{ marginTop: space.md }}>
          <Chip<string> options={REST_OPTIONS.map((r) => ({ value: String(r), label: `${r}s` }))} value={String(s.restSeconds)} onChange={(v) => set({ restSeconds: Number(v) })} />
        </View>
        <T v="bodyStrong" style={{ marginTop: space.lg }}>
          Units
        </T>
        <View style={{ marginTop: space.md }}>
          <Segmented<Units>
            options={[
              { value: 'metric', label: 'kg · cm' },
              { value: 'imperial', label: 'lb · ft' },
            ]}
            value={units}
            onChange={(u) => set({ units: u })}
            testIDPrefix="units"
          />
        </View>
      </Card>

      <T v="bodyStrong" style={{ marginTop: space.lg, marginBottom: space.sm }}>
        Weekly training plan
      </T>
      <Card style={{ paddingVertical: space.sm }}>
        {s.schedule.map((f, day) => (
          <View key={day} style={[styles.planRow, day > 0 && { borderTopWidth: 1, borderTopColor: c.border }]}>
            <T v="bodyStrong" style={{ width: 44 }}>
              {DAYS[day]}
            </T>
            <View style={{ flex: 1, flexDirection: 'row', gap: 6 }}>
              {FOCUS_ORDER.map((opt) => {
                const active = opt === f;
                return (
                  <Pressable
                    key={opt}
                    testID={`plan-${day}-${opt}`}
                    onPress={() => {
                      tap();
                      const next = [...s.schedule];
                      next[day] = opt;
                      set({ schedule: next });
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`${DAYS[day]} ${FOCUS_SHORT[opt]}`}
                    style={[styles.planChip, { backgroundColor: active ? c.primary : c.surfaceHigh }]}
                  >
                    <Text style={{ fontFamily: ff.semibold, fontSize: 12, color: active ? c.onPrimary : c.textDim }}>{FOCUS_SHORT[opt]}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
      </Card>

      <Label style={styles.section}>Reminders</Label>
      <Card style={{ paddingVertical: space.xs }}>
        <SwitchRow
          icon="notifications"
          title="Daily training reminder"
          detail={Platform.OS === 'web' ? 'Works in the phone app' : s.reminder.on ? `Every day at ${reminderLabel}, skipped once you're done` : 'Off'}
          value={s.reminder.on}
          onChange={(on) => set({ reminder: { ...s.reminder, on } })}
          testID="reminder-switch"
        />
        {s.reminder.on ? (
          <View style={[styles.row, { borderTopWidth: 1, borderTopColor: c.border }]}>
            <T color="dim" style={{ flex: 1 }}>
              Time
            </T>
            <Stepper label="reminder time" value={reminderLabel} onMinus={() => shiftReminder(-15)} onPlus={() => shiftReminder(15)} />
          </View>
        ) : null}
      </Card>

      <Label style={styles.section}>Feel</Label>
      <Card style={{ paddingVertical: space.xs }}>
        <SwitchRow icon="pulse" title="Vibration" value={s.haptics} onChange={(on) => dispatch({ type: 'setHaptics', on })} />
        <View style={{ height: 1, backgroundColor: c.border }} />
        <SwitchRow icon="eye" title="Reduce motion" detail="Calmer screens: no tilt, confetti or looping effects" value={s.reduceMotion} onChange={(reduceMotion) => set({ reduceMotion })} testID="reduce-motion" />
      </Card>

      <Label style={styles.section}>You</Label>
      <Pressable onPress={() => router.push('/onboarding?edit=1')} accessibilityRole="button">
        <Card style={styles.row}>
          <IconDisc icon="body" size={40} />
          <View style={{ flex: 1, marginLeft: space.md }}>
            <T v="bodyStrong">Body data</T>
            <T v="small" color="faint">
              {state.profile ? `${formatHeight(state.profile.heightCm, units)} · ${formatWeight(state.profile.weightKg, units)} · ${state.profile.age} y` : 'Not set'}
            </T>
          </View>
          <Ionicons name="chevron-forward" size={18} color={c.textFaint} />
        </Card>
      </Pressable>

      <Label style={styles.section}>Backup</Label>
      <Card>
        <T color="dim">Save a copy of your progress as text, then paste it back on a new phone.</T>
        <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md }}>
          <Button label="Export" icon="share-outline" variant="secondary" onPress={exportNow} style={{ flex: 1 }} testID="backup-export" />
          <Button label="Import" icon="download-outline" variant="secondary" onPress={() => setImporting((v) => !v)} style={{ flex: 1 }} testID="backup-import" />
        </View>
        {backupText ? (
          <View style={{ marginTop: space.md }}>
            <T v="small" color="faint">
              Copy all of this and keep it somewhere safe:
            </T>
            <TextInput value={backupText} editable={false} multiline selectTextOnFocus style={[styles.code, { color: c.textDim, backgroundColor: c.surfaceHigh }]} accessibilityLabel="Backup text" />
          </View>
        ) : null}
        {importing ? (
          <View style={{ marginTop: space.md }}>
            <TextInput
              value={importText}
              onChangeText={(t) => {
                setImportText(t);
                setImportError('');
              }}
              placeholder="Paste your backup here"
              placeholderTextColor={c.textFaint}
              multiline
              style={[styles.code, { color: c.text, backgroundColor: c.surfaceHigh, borderColor: importError ? c.danger : 'transparent', borderWidth: 1.5 }]}
              accessibilityLabel="Backup to import"
              testID="backup-input"
            />
            {importError ? (
              <T v="small" color={c.danger} style={{ marginTop: 4 }}>
                {importError}
              </T>
            ) : (
              <T v="small" color="faint" style={{ marginTop: 4 }}>
                This replaces the progress on this phone.
              </T>
            )}
            <Button label="Restore progress" onPress={importNow} disabled={!importText.trim()} style={{ marginTop: space.md }} testID="backup-restore" />
          </View>
        ) : null}
      </Card>

      <Label style={styles.section}>Danger zone</Label>
      {confirm ? (
        <Card>
          <T v="h2">Reset all progress?</T>
          <T color="dim" style={{ marginTop: 4 }}>
            EXP, skills, streak, badges, workouts and weigh-ins go to zero. Your profile and settings stay.
          </T>
          <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md }}>
            <Button label="Cancel" variant="secondary" onPress={() => setConfirm(false)} style={{ flex: 1 }} />
            <Button
              label="Reset"
              variant="danger"
              onPress={() => {
                dispatch({ type: 'reset', today });
                setConfirm(false);
              }}
              style={{ flex: 1 }}
              testID="confirm-reset"
            />
          </View>
        </Card>
      ) : (
        <Button label="Reset progress" variant="danger" icon="refresh" onPress={() => setConfirm(true)} />
      )}
      <Text style={{ color: c.textFaint, textAlign: 'center', marginTop: space.xl, fontSize: 12, fontFamily: ff.regular }}>
        Calisthenics Awakening{VERSION ? ` · v${VERSION}` : ''}
      </Text>
      <View style={{ height: radius.lg }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center' },
  section: { marginTop: space.xl, marginBottom: space.md },
  row: { flexDirection: 'row', alignItems: 'center', padding: space.md },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md },
  swatchRing: { padding: 3, borderRadius: 26, borderWidth: 2 },
  swatch: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  planRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.sm },
  planChip: { flex: 1, height: 34, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  stepBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  stepValue: { fontFamily: ff.semibold, fontSize: 16, minWidth: 82, textAlign: 'center', fontVariant: ['tabular-nums'] },
  code: { marginTop: space.sm, borderRadius: radius.md, padding: space.md, minHeight: 96, maxHeight: 180, fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontSize: 11, textAlignVertical: 'top' },
});
