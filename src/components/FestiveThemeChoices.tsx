import { StyleSheet, Text, View } from 'react-native';

import { FESTIVE_THEMES, festiveThemePatch } from '@/src/branding/festive';
import { HOLIDAY_WINDOWS } from '@/src/branding/holidayCalendar';
import { holidayPreviewEnabled, setHolidayPreview } from '@/src/branding/holidayPreview';
import { festivePickerSelection } from '@/src/branding/resolveFestive';
import { useHolidayPreview } from '@/src/branding/useHolidayPreview';
import type { Branding, FestiveThemeId } from '@/src/branding/types';
import { Chip } from '@/src/components/ui';
import { usePreferences } from '@/src/preferences/PreferencesProvider';
import { chrome } from '@/src/theme/chrome';

export function FestiveThemeChoices({
  branding,
  onChange,
}: {
  branding: Branding;
  onChange: (patch: Partial<Branding>) => void;
}) {
  const { preferences, update } = usePreferences();
  const selected = festivePickerSelection(branding.festiveTheme, preferences.holidayAnimations);
  const preview = useHolidayPreview();
  const showPreview = holidayPreviewEnabled();

  const choose = (id: FestiveThemeId) => {
    if (id === 'off') {
      void update({ holidayAnimations: false });
      onChange(festiveThemePatch(branding, 'off'));
      return;
    }
    if (id === 'auto') {
      void update({ holidayAnimations: true });
      onChange(festiveThemePatch(branding, 'auto'));
      return;
    }
    onChange(festiveThemePatch(branding, id));
  };

  return (
    <View style={styles.block}>
      <Text style={styles.label}>Festive theme</Text>
      <Text style={styles.help}>
        Auto follows the date on this device and keeps the gym colors. A holiday look swaps in its own palette, character marks, and a rare flyover. Off stops the date animation. The clock and the three-second warning stay in front.
      </Text>
      <View style={styles.chips}>
        {FESTIVE_THEMES.map((theme) => (
          <Chip
            key={theme.id}
            label={theme.name}
            color={theme.colors?.uiColor ?? branding.uiColor}
            selected={selected === theme.id}
            onPress={() => choose(theme.id)}
            testID={`festive-${theme.id}`}
          />
        ))}
      </View>
      {showPreview ? (
        <View style={styles.block}>
          <Text style={styles.label}>Preview holiday</Text>
          <Text style={styles.help}>
            Shows that holiday on the timer and in the preview above, including the occasional flyover, without changing the device date. Development builds only.
          </Text>
          <View style={styles.chips}>
            <Chip
              label="Live date"
              color={branding.uiColor}
              selected={preview === null}
              onPress={() => {
                setHolidayPreview(null);
              }}
              testID="holiday-preview-live"
            />
            {HOLIDAY_WINDOWS.map((holiday) => (
              <Chip
                key={holiday.id}
                label={holiday.name}
                color={branding.uiColor}
                selected={preview === holiday.id}
                onPress={() => {
                  setHolidayPreview(holiday.id);
                }}
                testID={`holiday-preview-${holiday.id}`}
              />
            ))}
          </View>
        </View>
      ) : null}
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
