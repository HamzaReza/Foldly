import { memo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/ui/Card';
import type { IconName } from '@/ui/IconButton';
import { IconTile } from '@/ui/IconTile';
import { Text } from '@/ui/Text';
import { spacing, type ToneName } from '@/ui/tokens';

interface DailySectionProps {
  title?: string;
  /** Icon tile next to the title. */
  icon?: IconName;
  tone?: ToneName;
  children: ReactNode;
  testID?: string;
}

/** A paper card on the Daily screen: optional icon tile and heading, then its content. */
function DailySectionComponent({
  title,
  icon,
  tone = 'coral',
  children,
  testID,
}: DailySectionProps) {
  return (
    <Card style={styles.card} testID={testID}>
      {title !== undefined ? (
        <View style={styles.header}>
          {icon !== undefined ? <IconTile icon={icon} tone={tone} size={40} /> : null}
          <Text variant="heading" accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
        </View>
      ) : null}
      {children}
    </Card>
  );
}

export const DailySection = memo(DailySectionComponent);

const styles = StyleSheet.create({
  card: { padding: spacing.lg, gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  title: { flex: 1 },
});
