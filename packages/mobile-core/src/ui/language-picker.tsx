import { Ionicons } from '@expo/vector-icons';
import { LOCALES, type Locale } from '@vtp/shared-types';
import { useState } from 'react';
import { useI18n, type LocaleChoice } from '../i18n/i18n-context';
import { ListGroup, ListItem } from './components';
import { useColors } from './theme';

/** Each language in its own name, so whoever cannot read the current one still finds theirs. */
const SHORT_NAMES: Record<Locale, string> = { es: 'Español', en: 'English', 'pt-BR': 'Português' };

/**
 * Language selector: one row that shows the current choice and opens a list with a tick on the
 * chosen one. It looks the same with three languages or ten (adding one is a line in `LOCALES`).
 * "Automatic" follows the device's language.
 */
export function LanguagePicker() {
  const { choice, setChoice, core } = useI18n();
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const options: { value: LocaleChoice; label: string }[] = [
    { value: 'auto', label: core.language.automatic },
    ...LOCALES.map((locale) => ({ value: locale, label: SHORT_NAMES[locale] })),
  ];
  const current = options.find((option) => option.value === choice)?.label ?? '';
  return (
    <ListGroup>
      <ListItem
        icon="language"
        title={core.language.label}
        value={current}
        onPress={() => setOpen((was) => !was)}
        right={
          <Ionicons
            name={open ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={colors.faint}
            accessibilityElementsHidden
          />
        }
      />
      {open
        ? options.map((option) => (
            <ListItem
              key={option.value}
              title={option.label}
              onPress={() => {
                setChoice(option.value);
                setOpen(false);
              }}
              right={
                option.value === choice ? (
                  <Ionicons
                    name="checkmark"
                    size={20}
                    color={colors.primary}
                    accessibilityLabel={option.label}
                  />
                ) : (
                  <></>
                )
              }
            />
          ))
        : null}
    </ListGroup>
  );
}
