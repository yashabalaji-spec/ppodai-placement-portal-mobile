import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { TextInputProps } from 'react-native';
import { colors } from '../theme/colors';

type FormFieldProps = {
  label: string;
  accessibilityLabel?: string;
  value: string;
  placeholder: string;
  onChangeText: (value: string) => void;
  keyboardType?: TextInputProps['keyboardType'];
  autoCapitalize?: TextInputProps['autoCapitalize'];
  secureTextEntry?: boolean;
  rightAccessory?: React.ReactNode;
  onSubmitEditing?: TextInputProps['onSubmitEditing'];
  returnKeyType?: TextInputProps['returnKeyType'];
  onToggleSecure?: () => void;
  secureTextLabel?: string;
  error?: string;
};

export function FormField({
  label,
  accessibilityLabel,
  value,
  placeholder,
  onChangeText,
  keyboardType,
  autoCapitalize,
  secureTextEntry,
  rightAccessory,
  onSubmitEditing,
  returnKeyType,
  onToggleSecure,
  secureTextLabel,
  error,
}: FormFieldProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputRow}>
        <TextInput
          accessibilityLabel={
            accessibilityLabel ?? (error ? `${label}, invalid` : label)
          }
          accessibilityHint={error ? `Error: ${error}` : undefined}
          autoCapitalize={autoCapitalize}
          autoCorrect={false}
          keyboardType={keyboardType}
          onChangeText={onChangeText}
          onSubmitEditing={onSubmitEditing}
          placeholder={placeholder}
          placeholderTextColor={colors.muted}
          returnKeyType={returnKeyType}
          secureTextEntry={secureTextEntry}
          style={[
            styles.input,
            onToggleSecure && styles.inputWithAction,
            error && styles.inputError,
          ]}
          value={value}
        />
        {onToggleSecure && secureTextLabel ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={secureTextLabel}
            onPress={onToggleSecure}
            style={styles.secureToggle}
          >
            <Text style={styles.secureToggleText}>{secureTextLabel}</Text>
          </Pressable>
        ) : null}
        {rightAccessory}
      </View>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 20,
  },
  inputRow: {
    alignItems: 'center',
    flexDirection: 'row',
    position: 'relative',
  },
  label: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 8,
  },
  input: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    color: colors.text,
    flex: 1,
    fontSize: 16,
    minHeight: 54,
    paddingHorizontal: 16,
  },
  inputError: {
    borderColor: colors.error,
  },
  inputWithAction: {
    paddingRight: 76,
  },
  secureToggle: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 12,
    position: 'absolute',
    right: 2,
  },
  secureToggleText: {
    color: colors.navy,
    fontSize: 13,
    fontWeight: '700',
  },
  errorText: {
    color: colors.error,
    fontSize: 12,
    marginTop: 6,
  },
});
