import { Ionicons } from '@expo/vector-icons';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Appearance } from 'react-native';
import { useI18n } from '../i18n/i18n-context';
import { devicePreference } from '../i18n/preference-store';
import { ListGroup, ListItem } from './components';
import { useColors } from './theme';

/** The person's choice: follow the phone, or always light or dark. */
export type ThemeChoice = 'system' | 'light' | 'dark';

const THEME_CHOICES: readonly ThemeChoice[] = ['system', 'light', 'dark'];
const store = devicePreference('vtp.theme');

/** Tells React Native which scheme to use: every `useColorScheme` and native control follows. */
function apply(choice: ThemeChoice) {
  try {
    Appearance.setColorScheme(choice === 'system' ? 'unspecified' : choice);
  } catch {
    // A platform without it keeps following the phone.
  }
}

interface ThemeValue {
  choice: ThemeChoice;
  setChoice(choice: ThemeChoice): void;
}

const ThemeContext = createContext<ThemeValue | null>(null);

/** Remembers the theme on the device and applies it when the app opens. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [choice, setChoiceState] = useState<ThemeChoice>('system');

  useEffect(() => {
    let active = true;
    void store
      .load()
      .then((saved) => {
        if (!active || !THEME_CHOICES.includes(saved as ThemeChoice)) return;
        setChoiceState(saved as ThemeChoice);
        apply(saved as ThemeChoice);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const setChoice = useCallback((next: ThemeChoice) => {
    setChoiceState(next);
    apply(next);
    void store.save(next === 'system' ? null : next).catch(() => undefined);
  }, []);

  const value = useMemo(() => ({ choice, setChoice }), [choice, setChoice]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useThemeChoice(): ThemeValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useThemeChoice must be used inside ThemeProvider');
  return value;
}

const ICONS = {
  system: 'phone-portrait-outline',
  light: 'sunny-outline',
  dark: 'moon-outline',
} as const;

/** Theme selector: one row with the current choice that opens a list, like the language one. */
export function ThemePicker() {
  const { choice, setChoice } = useThemeChoice();
  const { core } = useI18n();
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const t = core.theme;
  const options = THEME_CHOICES.map((value) => ({ value, label: t[value] }));
  const current = options.find((option) => option.value === choice)?.label ?? '';
  return (
    <ListGroup>
      <ListItem
        icon={ICONS[choice]}
        title={t.label}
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
              icon={ICONS[option.value]}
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
