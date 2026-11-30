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

type Props = NativeStackScreenProps<RootStackParamList, 'ResetPassword'>;

export function ResetPasswordScreen({ navigation }: Props) {
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const resetPassword = async () => {
    setMessage(null);
    setError(null);
    if (!token.trim()) {
      setError('Enter the one-time token from your reset email.');
      return;
    }
    if (password.length < 12 || password.length > 128) {
      setError('Password must be between 12 and 128 characters.');
      return;
    }
    if (password !== confirmation) {
      setError('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      await authApi.completePasswordReset({
        token: token.trim(),
        newPassword: password,
      });
      setMessage('Password reset. You can now sign in with your new password.');
      setToken('');
      setPassword('');
      setConfirmation('');
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Unable to reset your password.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AppScreen keyboardAware>
      <BrandHeader />
      <Text style={styles.title}>Choose a new password</Text>
      <Text style={styles.subtitle}>
        Reset tokens expire after 15 minutes and can only be used once.
      </Text>
      {error ? <FeedbackMessage message={error} /> : null}
      {message ? <FeedbackMessage message={message} tone="success" /> : null}
      <FormField
        autoCapitalize="none"
        label="One-time reset token"
        onChangeText={setToken}
        placeholder="Paste the token from your email"
        value={token}
      />
      <FormField
        label="New password"
        onChangeText={setPassword}
        placeholder="At least 12 characters"
        secureTextEntry={!passwordVisible}
        secureTextLabel={passwordVisible ? 'Hide' : 'Show'}
        onToggleSecure={() => setPasswordVisible(value => !value)}
        value={password}
      />
      <FormField
        label="Confirm new password"
        onChangeText={setConfirmation}
        placeholder="Re-enter your new password"
        secureTextEntry={!passwordVisible}
        value={confirmation}
      />
      <PrimaryButton
        title="Reset password"
        loading={isSubmitting}
        onPress={() => {
          resetPassword();
        }}
      />
      <Pressable
        accessibilityRole="button"
        onPress={() => navigation.navigate('Login')}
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
