import { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { authApi } from '../../auth/AuthApi';
import { AppScreen } from '../../components/AppScreen';
import { BrandHeader } from '../../components/BrandHeader';
import { FeedbackMessage } from '../../components/FeedbackMessage';
import { FormField } from '../../components/FormField';
import { PrimaryButton } from '../../components/PrimaryButton';
import type { RootStackParamList } from '../../types/navigation';
import { colors } from '../../theme/colors';

type Props = NativeStackScreenProps<RootStackParamList, 'ForgotPassword'>;

export function ForgotPasswordScreen({ navigation }: Props) {
  const [identifier, setIdentifier] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const requestReset = async () => {
    setMessage(null);
    setError(null);
    if (!identifier.trim()) {
      setError('Enter your login ID or email.');
      return;
    }

    setIsSubmitting(true);
    try {
      await authApi.requestPasswordReset(identifier.trim());
      setMessage('If the account exists, password reset instructions will be sent.');
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Unable to request a password reset.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AppScreen keyboardAware>
      <BrandHeader />
      <Text style={styles.title}>Reset your password</Text>
      <Text style={styles.subtitle}>
        Enter your assigned login ID or account email. If an account matches,
        reset instructions will be sent to its registered email.
      </Text>
      {error ? <FeedbackMessage message={error} /> : null}
      {message ? <FeedbackMessage message={message} tone="success" /> : null}
      <FormField
        autoCapitalize="none"
        label="Login ID or email"
        onChangeText={setIdentifier}
        placeholder="Enter your assigned ID or email"
        value={identifier}
      />
      <PrimaryButton
        title="Send reset instructions"
        loading={isSubmitting}
        onPress={() => {
          requestReset();
        }}
      />
      <Pressable
        accessibilityRole="button"
        onPress={() => navigation.navigate('ResetPassword')}
        style={styles.linkButton}
      >
        <Text style={styles.link}>I have a reset token</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        onPress={() => navigation.goBack()}
        style={styles.linkButton}
      >
        <Text style={styles.link}>Back to sign in</Text>
      </Pressable>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  title: {
    color: colors.navy,
    fontSize: 26,
    fontWeight: '800',
  },
  subtitle: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 22,
    marginTop: 10,
  },
  linkButton: {
    alignSelf: 'center',
    justifyContent: 'center',
    minHeight: 46,
    paddingHorizontal: 12,
  },
  link: {
    color: colors.navy,
    fontSize: 14,
    fontWeight: '700',
  },
});
