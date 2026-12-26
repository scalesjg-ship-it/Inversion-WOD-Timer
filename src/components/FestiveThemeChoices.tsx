import { StyleSheet, Text, View } from 'react-native';

import { FESTIVE_THEMES, festiveThemePatch } from '@/src/branding/festive';
import type { Branding } from '@/src/branding/types';
import { Chip } from '@/src/components/ui';
import { chrome } from '@/src/theme/chrome';

export function FestiveThemeChoices({
  branding,
  onChange,
}: {
  branding: Branding;
  onChange: (patch: Partial<Branding>) => void;
}) {
  return (
    <View style={styles.block}>
      <Text style={styles.label}>Festive theme</Text>
      <Text style={styles.help}>
        Holiday colors and a light animation behind the logo. Off returns to the gym colors. The clock and the three-second warning stay in front.
      </Text>
      <View style={styles.chips}>
        {FESTIVE_THEMES.map((theme) => (
          <Chip
            key={theme.id}
            label={theme.name}
            color={theme.colors?.uiColor ?? branding.uiColor}
            selected={branding.festiveTheme === theme.id}
            onPress={() => onChange(festiveThemePatch(branding, theme.id))}
            testID={`festive-${theme.id}`}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    gap: 8,
  },
  label: {
    marginTop: 8,
    color: chrome.muted,
    fontSize: 13,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    fontFamily: 'OswaldMedium',
  },
  help: {
    color: chrome.muted,
    fontSize: 14,
    lineHeight: 20,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
});
