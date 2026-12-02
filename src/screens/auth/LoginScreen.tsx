import { useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppScreen } from '../../components/AppScreen';
import { BrandHeader } from '../../components/BrandHeader';
import { FeedbackMessage } from '../../components/FeedbackMessage';
import { FormField } from '../../components/FormField';
import { PrimaryButton } from '../../components/PrimaryButton';
import { StudentRegistrationModal } from './StudentRegistrationModal';
import { useAuth } from '../../auth/AuthContext';
import { DemoAccountPicker } from '../dev/DemoAccountPicker';
import type { RootStackParamList } from '../../types/navigation';
import { colors } from '../../theme/colors';

type Props = NativeStackScreenProps<RootStackParamList, 'Login'>;

export function LoginScreen({ navigation }: Props) {
  const { signIn, logoutNotice } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [registrationVisible, setRegistrationVisible] = useState(false);
  const [registrationDemoVisible, setRegistrationDemoVisible] = useState(false);
  const [demoPickerVisible, setDemoPickerVisible] = useState(false);
  const submissionInProgress = useRef(false);

  const handleSubmit = async () => {
    if (submissionInProgress.current) return;
    setErrorMessage(null);
    if (!identifier.trim() || !password) {
      setErrorMessage('Enter your login ID or email and password.');
      return;
    }

    submissionInProgress.current = true;
    setIsSubmitting(true);
    try {
      await signIn({ identifier: identifier.trim(), password, rememberMe });
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Sign in failed. Try again.',
      );
    } finally {
      submissionInProgress.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <AppScreen keyboardAware>
      <BrandHeader />
      <View style={styles.heading}>
        <Text style={styles.title}>Welcome back</Text>
        <Text style={styles.subtitle}>
          Sign in with your assigned account to continue.
        </Text>
      </View>
      {logoutNotice ? <FeedbackMessage message={logoutNotice} tone="info" /> : null}
      {errorMessage ? <FeedbackMessage message={errorMessage} /> : null}
      <FormField
        autoCapitalize="none"
        label="Login ID / USN / Email"
        onChangeText={setIdentifier}
        placeholder="Enter your USN, staff login ID, or email"
        value={identifier}
      />
      <FormField
        label="Password"
        onChangeText={setPassword}
        placeholder="Enter your password"
        secureTextEntry={!passwordVisible}
        secureTextLabel={passwordVisible ? 'Hide' : 'Show'}
        onToggleSecure={() => setPasswordVisible(value => !value)}
        value={password}
      />
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: rememberMe }}
        onPress={() => setRememberMe(value => !value)}
        style={styles.rememberRow}
      >
        <View style={[styles.checkbox, rememberMe && styles.checkboxChecked]}>
          {rememberMe ? <Text style={styles.checkmark}>✓</Text> : null}
        </View>
        <Text style={styles.rememberLabel}>Remember me on this device</Text>
      </Pressable>
      <PrimaryButton
        title="Sign in"
        loading={isSubmitting}
        onPress={() => {
          handleSubmit();
        }}
      />
      <Pressable
        accessibilityLabel="Forgot password?"
        accessibilityRole="button"
        onPress={() => navigation.navigate('ForgotPassword')}
        style={styles.linkButton}
      >
        <Text style={styles.link}>Forgot password?</Text>
      </Pressable>
      {__DEV__ ? (
        <>
          <Pressable
            accessibilityRole="button"
            onPress={() => setDemoPickerVisible(true)}
            style={styles.linkButton}
          >
            <Text style={styles.link}>Open local demo accounts (simulated)</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate('BackendDiagnostics')}
            style={styles.linkButton}
          >
            <Text style={styles.link}>Backend diagnostics</Text>
          </Pressable>
        </>
      ) : null}
      <Pressable
        accessibilityLabel="Create a student account"
        accessibilityRole="button"
        onPress={() => setRegistrationVisible(true)}
        style={styles.linkButton}
      >
        <Text style={styles.link}>Create a student account</Text>
      </Pressable>
      <StudentRegistrationModal
        demoMode={registrationDemoVisible}
        onClose={() => {
          setRegistrationVisible(false);
          setRegistrationDemoVisible(false);
        }}
        onComplete={registeredIdentifier => setIdentifier(registeredIdentifier)}
        visible={registrationVisible || registrationDemoVisible}
      />
      {__DEV__ ? (
        <>
          <Pressable
            accessibilityLabel="Open simulated student registration"
            accessibilityRole="button"
            onPress={() => setRegistrationDemoVisible(true)}
            style={styles.linkButton}
          >
            <Text style={styles.link}>Try registration demo (no delivery)</Text>
          </Pressable>
          <DemoAccountPicker
            onClose={() => setDemoPickerVisible(false)}
            onSelect={(demoIdentifier, demoPassword) => {
              setIdentifier(demoIdentifier);
              setPassword(demoPassword);
              setErrorMessage(null);
              setDemoPickerVisible(false);
            }}
            visible={demoPickerVisible}
          />
        </>
      ) : null}
      <Text style={styles.footer}>GAT PPODAI | Placement Portal</Text>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  heading: {
    marginBottom: 28,
  },
  title: {
    color: colors.navy,
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  subtitle: {
    color: colors.muted,
    fontSize: 15,
    lineHeight: 23,
    marginTop: 8,
  },
  rememberRow: {
    alignItems: 'center',
    flexDirection: 'row',
    marginBottom: 22,
    minHeight: 44,
  },
  checkbox: {
    alignItems: 'center',
    borderColor: colors.border,
    borderRadius: 5,
    borderWidth: 1,
    height: 22,
    justifyContent: 'center',
    marginRight: 10,
    width: 22,
  },
  checkboxChecked: {
    backgroundColor: colors.navy,
    borderColor: colors.navy,
  },
  checkmark: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '800',
  },
  rememberLabel: {
    color: colors.text,
    fontSize: 14,
  },
  linkButton: {
    alignSelf: 'center',
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 10,
  },
  link: {
    color: colors.navy,
    fontSize: 14,
    fontWeight: '700',
  },
  footer: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 20,
    textAlign: 'center',
  },
});
