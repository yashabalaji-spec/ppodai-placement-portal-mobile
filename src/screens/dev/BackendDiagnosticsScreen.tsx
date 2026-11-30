import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ApiError } from '../../api/ApiError';
import { apiClient } from '../../api/client';
import { AppScreen } from '../../components/AppScreen';
import { FeedbackMessage } from '../../components/FeedbackMessage';
import { LoadingView } from '../../components/LoadingView';
import { PrimaryButton } from '../../components/PrimaryButton';
import { colors } from '../../theme/colors';
import type { RootStackParamList } from '../../types/navigation';

type Props = NativeStackScreenProps<RootStackParamList, 'BackendDiagnostics'>;

export function BackendDiagnosticsScreen({ navigation }: Props) {
  const [isChecking, setIsChecking] = useState(true);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  const checkConnection = useCallback(async () => {
    setIsChecking(true);
    setConnectionError(null);
    try {
      await apiClient.request<{ status: 'ok' }>('health');
    } catch (error) {
      setConnectionError(
        error instanceof ApiError
          ? error.message
          : 'Unable to check the backend connection.',
      );
    } finally {
      setIsChecking(false);
    }
  }, []);

  useEffect(() => {
    checkConnection();
  }, [checkConnection]);

  return (
    <AppScreen>
      <Text style={styles.title}>Backend diagnostics</Text>
      <Text style={styles.description}>
        Development-only check of the mobile API and its database connection.
      </Text>
      {isChecking ? (
        <LoadingView label="Checking backend connection…" />
      ) : connectionError ? (
        <FeedbackMessage message={connectionError} />
      ) : (
        <View style={styles.success}>
          <Text style={styles.successText}>Backend is connected.</Text>
        </View>
      )}
      <PrimaryButton
        title="Check again"
        loading={isChecking}
        onPress={() => {
          checkConnection();
        }}
      />
      <PrimaryButton
        title="Back to sign in"
        onPress={() => navigation.goBack()}
      />
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  title: {
    color: colors.navy,
    fontSize: 24,
    fontWeight: '800',
    marginBottom: 8,
  },
  description: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 20,
  },
  success: {
    backgroundColor: colors.infoBackground,
    borderRadius: 10,
    marginBottom: 16,
    padding: 14,
  },
  successText: {
    color: colors.success,
    fontSize: 14,
    fontWeight: '700',
  },
});
