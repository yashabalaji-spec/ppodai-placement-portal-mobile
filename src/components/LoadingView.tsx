import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme/colors';

type LoadingViewProps = {
  label: string;
};

export function LoadingView({ label }: LoadingViewProps) {
  return (
    <View accessibilityRole="progressbar" style={styles.container}>
      <ActivityIndicator color={colors.navy} size="large" />
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    paddingVertical: 32,
  },
  label: {
    color: colors.muted,
    fontSize: 14,
    marginTop: 12,
  },
});
