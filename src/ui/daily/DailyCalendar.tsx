import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, useMemo, useState } from 'react';
import { I18nManager, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { DailyHistory } from '@/game/dailySeed';
import { IconButton } from '@/ui/IconButton';
import { colors, fontSizes, spacing } from '@/ui/tokens';

import { DailySection } from './DailySection';
import {
  compareMonths,
  earliestMonth,
  firstDayOf,
  formatDateKey,
  monthGrid,
  monthOf,
  shiftMonth,
  weekdayNames,
  type Month,
} from './dailyView';

interface DailyCalendarProps {
  history: DailyHistory;
  today: string;
  language: string;
}

interface DayCellProps {
  dateKey: string;
  done: boolean;
  actions: number;
  isToday: boolean;
  language: string;
}

const DayCell = memo(function DayCell({ dateKey, done, actions, isToday, language }: DayCellProps) {
  const { t } = useTranslation();
  const dateText = formatDateKey(dateKey, language, { month: 'long', day: 'numeric' });
  const status = done
    ? t('daily.dayDone', { date: dateText, count: actions })
    : t('daily.dayOpen', { date: dateText });
  return (
    <View
      style={styles.cell}
      accessible
      accessibilityLabel={isToday ? `${t('daily.dayToday', { date: status })}` : status}
      testID={done ? `daily-day-done-${dateKey}` : undefined}
    >
      <View style={[styles.day, done && styles.dayDone, isToday && styles.dayToday]}>
        {done ? (
          <Ionicons name="checkmark" size={18} color={colors.accentInk} />
        ) : (
          <Text style={styles.dayText}>{Number(dateKey.slice(8, 10))}</Text>
        )}
      </View>
    </View>
  );
});

/**
 * Month view of completed dailies (spec §12.4), on local dates, weeks starting on Monday. Pages
 * back to the oldest completed day and forward to the current month.
 */
function DailyCalendarComponent({ history, today, language }: DailyCalendarProps) {
  const { t } = useTranslation();
  const current = useMemo(() => monthOf(today), [today]);
  const [shown, setShown] = useState<Month>(current);
  const earliest = useMemo(() => earliestMonth(history, today), [history, today]);
  // Today moved into a new month while the screen was open: follow it if it was showing the old one.
  const month = compareMonths(shown, current) > 0 ? current : shown;
  const weeks = useMemo(() => monthGrid(month), [month]);
  const weekdays = useMemo(() => weekdayNames(language), [language]);
  const title = formatDateKey(firstDayOf(month), language, { month: 'long', year: 'numeric' });
  const canPrev = compareMonths(month, earliest) > 0;
  const canNext = compareMonths(month, current) < 0;
  const flip = I18nManager.isRTL ? styles.mirrored : undefined;

  return (
    <DailySection title={t('daily.calendarTitle')} testID="daily-calendar">
      <View style={styles.nav}>
        <IconButton
          icon="chevron-back"
          accessibilityLabel={t('daily.prevMonth')}
          onPress={() => setShown(shiftMonth(month, -1))}
          disabled={!canPrev}
          style={flip}
          testID="daily-prev-month"
        />
        <Text style={styles.month} accessibilityRole="header" testID="daily-month">
          {title}
        </Text>
        <IconButton
          icon="chevron-forward"
          accessibilityLabel={t('daily.nextMonth')}
          onPress={() => setShown(shiftMonth(month, 1))}
          disabled={!canNext}
          style={flip}
          testID="daily-next-month"
        />
      </View>
      <View style={styles.week} importantForAccessibility="no-hide-descendants">
        {weekdays.map((name, i) => (
          <Text key={i} style={styles.weekday}>
            {name}
          </Text>
        ))}
      </View>
      {weeks.map((week, w) => (
        <View key={w} style={styles.week}>
          {week.map((dateKey, d) =>
            dateKey === null ? (
              <View key={d} style={styles.cell} />
            ) : (
              <DayCell
                key={dateKey}
                dateKey={dateKey}
                done={history[dateKey] !== undefined}
                actions={history[dateKey]?.actions ?? 0}
                isToday={dateKey === today}
                language={language}
              />
            ),
          )}
        </View>
      ))}
    </DailySection>
  );
}

export const DailyCalendar = memo(DailyCalendarComponent);

const styles = StyleSheet.create({
  nav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  mirrored: { transform: [{ scaleX: -1 }] },
  month: {
    flex: 1,
    textAlign: 'center',
    fontSize: fontSizes.body,
    fontWeight: '700',
    color: colors.ink,
  },
  week: { flexDirection: 'row' },
  weekday: {
    flex: 1,
    textAlign: 'center',
    fontSize: fontSizes.caption,
    fontWeight: '700',
    color: colors.inkMuted,
  },
  cell: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 2 },
  day: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayDone: { backgroundColor: colors.accent },
  dayToday: { borderWidth: 2, borderColor: colors.ink },
  dayText: { fontSize: fontSizes.small, color: colors.ink },
});
