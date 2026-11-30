import { StyleSheet, Text } from 'react-native';
import { AppScreen } from '../../components/AppScreen';
import { FeedbackMessage } from '../../components/FeedbackMessage';
import { LoadingView } from '../../components/LoadingView';
import { PrimaryButton } from '../../components/PrimaryButton';
import { useAuth } from '../../auth/AuthContext';
import { colors } from '../../theme/colors';

export function SessionRestoreScreen() {
  const { retrySessionRestore } = useAuth();
  return (
    <AppScreen>
      <Text style={styles.title}>Restoring session</Text>
      <LoadingView label="Checking your secure session…" />
      <PrimaryButton
        title="Retry"
        onPress={() => {
          retrySessionRestore();
        }}
      />
    </AppScreen>
  );
}

export function SessionRestoreErrorScreen() {
  const { retrySessionRestore } = useAuth();
  return (
    <AppScreen>
      <Text style={styles.title}>Could not restore your session</Text>
      <FeedbackMessage
        message="Check your connection and try again. Your secure session has been kept for retry."
      />
      <PrimaryButton
        title="Retry"
        onPress={() => {
          retrySessionRestore();
        }}
      />
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  title: {
    color: colors.navy,
    fontSize: 24,
    fontWeight: '800',
    marginBottom: 12,
  },
});
