import { DefaultTheme } from '@react-navigation/native';
import { colors } from './colors';

export const navigationTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: colors.navy,
    background: colors.background,
    card: colors.white,
    text: colors.text,
    border: colors.border,
  },
};
