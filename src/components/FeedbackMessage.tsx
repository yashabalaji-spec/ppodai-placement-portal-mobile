import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme/colors';

type FeedbackMessageProps = {
  message: string;
  tone?: 'error' | 'success' | 'info';
};

const toneColors = {
  error: colors.error,
  success: colors.success,
  info: colors.navy,
};

export function FeedbackMessage({
  message,
  tone = 'error',
}: FeedbackMessageProps) {
  return (
    <View
      accessibilityRole={tone === 'error' ? 'alert' : 'summary'}
      style={[styles.container, { borderColor: toneColors[tone] }]}
    >
      <Text style={[styles.message, { color: toneColors[tone] }]}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.white,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 18,
    padding: 12,
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
  },
});
