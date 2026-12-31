import {
  ActivityIndicator,
  Pressable,
  PressableProps,
  StyleSheet,
  Text,
} from 'react-native';
import { colors } from '../theme/colors';

type PrimaryButtonProps = {
  title: string;
  onPress: NonNullable<PressableProps['onPress']>;
  disabled?: boolean;
  loading?: boolean;
  color?: string;
};

export function PrimaryButton({
  title,
  onPress,
  disabled = false,
  loading = false,
  color = colors.navy,
}: PrimaryButtonProps) {
  const isDisabled = disabled || loading || onPress == null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: isDisabled }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: color },
        isDisabled && styles.disabled,
        pressed && !isDisabled && styles.pressed,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={colors.white} />
      ) : (
        <Text style={styles.title}>{title}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
  alignItems: 'center',
  borderRadius: 12,
  justifyContent: 'center',
  minHeight: 54,
  paddingHorizontal: 20,
  marginBottom: 12,
  },
  disabled: {
    backgroundColor: colors.disabled,
  },
  pressed: {
    opacity: 0.85,
  },
  title: {
    color: colors.white,
    fontSize: 16,
    fontWeight: '700',
  },
});
