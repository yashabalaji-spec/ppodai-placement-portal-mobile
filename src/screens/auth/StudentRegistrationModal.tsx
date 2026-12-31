import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { authApi } from '../../auth/AuthApi';
import { DEPARTMENTS } from '../../types/auth';
import {
  validateStudentRegistration,
  type StudentRegistrationInput,
} from '../../domain/studentRegistration';
import { colors } from '../../theme/colors';
import { FormField } from '../../components/FormField';
import { PrimaryButton } from '../../components/PrimaryButton';

type Props = {
  visible: boolean;
  onClose: () => void;
  onComplete: (identifier: string) => void;
};

type VerificationChannel = 'email' | 'phone';

const CHANNEL_TITLES: Record<VerificationChannel, string> = {
  email: 'College email',
  phone: 'Phone number',
};

const EMPTY_INPUT: StudentRegistrationInput = {
  fullName: '',
  usn: '',
  personalEmail: '',
  collegeEmail: '',
  phone: '',
  department: 'CSE',
  degree: '',
  batch: '',
  semester: '',
  password: '',
  confirmPassword: '',
};

export function StudentRegistrationModal({
  visible,
  onClose,
  onComplete,
}: Props) {
  const [input, setInput] = useState(EMPTY_INPUT);
  const [errors, setErrors] = useState<
    Partial<Record<keyof StudentRegistrationInput, string>>
  >({});
  const [registrationId, setRegistrationId] = useState<string | null>(null);
  const [emailSent, setEmailSent] = useState(false);
  const [phoneSent, setPhoneSent] = useState(false);
  const [verified, setVerified] = useState<Record<VerificationChannel, boolean>>({
    email: false,
    phone: false,
  });
  const [codes, setCodes] = useState<Record<VerificationChannel, string>>({
    email: '',
    phone: '',
  });
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activatedIdentifier, setActivatedIdentifier] =
    useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const updateField = <K extends keyof StudentRegistrationInput>(
    key: K,
    value: StudentRegistrationInput[K],
  ) => {
    setInput((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const reset = () => {
    setInput(EMPTY_INPUT);
    setErrors({});
    setRegistrationId(null);
    setEmailSent(false);
    setPhoneSent(false);
    setVerified({ email: false, phone: false });
    setCodes({ email: '', phone: '' });
    setMessage(null);
    setError(null);
    setActivatedIdentifier(null);
    setIsSubmitting(false);
  };

  const close = () => {
    reset();
    onClose();
  };

  const beginVerification = async () => {
    setError(null);
    setMessage(null);

    const fieldErrors = validateStudentRegistration(input);
    setErrors(fieldErrors);

    if (Object.keys(fieldErrors).length) return;

    setIsSubmitting(true);

    try {
      const result = await authApi.startStudentRegistration(input);

      setRegistrationId(result.registrationId);
      setEmailSent(result.emailSent);
      setPhoneSent(result.phoneSent);

      setMessage([
        result.emailSent
          ? 'College email verification code sent.'
          : 'College email delivery failed. Use the resend button to try again.',
        result.phoneSent
          ? 'Phone verification code sent.'
          : 'Phone delivery failed. Use the resend button to try again.',
      ].join(' '));
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : 'Unable to start registration.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const verifyChannel = async (channel: VerificationChannel) => {
    setError(null);
    setMessage(null);

    if (!registrationId) return;

    setIsSubmitting(true);

    try {
      const progress = channel === 'email'
        ? await authApi.verifyStudentRegistrationEmail(registrationId, codes.email)
        : await authApi.verifyStudentRegistrationPhone(registrationId, codes.phone);

      setVerified({
        email: progress.emailVerified,
        phone: progress.phoneVerified,
      });

      if (progress.activated) {
        const identifier =
          progress.identifier ?? input.usn.trim().toUpperCase();

        setActivatedIdentifier(identifier);

        setInput((current) => ({
          ...current,
          password: '',
          confirmPassword: '',
        }));

        onComplete(identifier);

        setMessage(
          'Account activated. Sign in with your USN and password. FPC profile verification is still required for placement workflows.',
        );
      } else {
        setMessage(`${CHANNEL_TITLES[channel]} verified.`);
      }
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : 'Unable to verify your email.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const resendCode = async (channel: VerificationChannel) => {
    setError(null);
    setMessage(null);

    if (!registrationId) return;

    setIsSubmitting(true);

    try {
      await authApi.resendStudentRegistrationCode(registrationId, channel);

      setCodes((current) => ({ ...current, [channel]: '' }));
      if (channel === 'email') setEmailSent(true);
      else setPhoneSent(true);
      setMessage(
        `A new ${CHANNEL_TITLES[channel].toLowerCase()} verification code was requested.`,
      );
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : 'Unable to resend the verification code.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      animationType="slide"
      onRequestClose={close}
      visible={visible}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.safeArea}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.heading}>
            <View style={styles.headingCopy}>
              <Text style={styles.title}>
                Student account registration
              </Text>
              <Text style={styles.subtitle}>
                Create a mobile account with verified college email and phone
              </Text>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close student registration"
              onPress={close}
            >
              <Text style={styles.close}>×</Text>
            </Pressable>
          </View>

          {activatedIdentifier ? (
            <View style={styles.card}>
              <Text
                accessibilityRole="header"
                style={styles.successTitle}
              >
                Account activated
              </Text>

              <Text style={styles.body}>
                {activatedIdentifier} can now sign in. An FPC must
                separately verify your student profile before you can
                access placement drives, applications, resumes, offers,
                or bonds.
              </Text>

              <PrimaryButton onPress={close} title="Done" />
            </View>
          ) : registrationId ? (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>
                Verify your college email and phone
              </Text>

              <Text style={styles.body}>
                Your account activates after the backend confirms both
                verification codes. Verification codes are never displayed
                in this app.
              </Text>

              {(['email', 'phone'] as const).map((channel) => {
                const sent = channel === 'email' ? emailSent : phoneSent;
                const destination = channel === 'email'
                  ? input.collegeEmail
                  : input.phone;

                return (
                  <View key={channel} style={styles.verificationCard}>
                    <Text style={styles.fieldLabel}>
                      {CHANNEL_TITLES[channel]}
                    </Text>

                    <Text style={styles.body}>
                      {sent
                        ? `Verification code sent to ${destination}.`
                        : 'Code delivery failed. Request a new code to continue.'}
                    </Text>

                    {verified[channel] ? (
                      <Text style={styles.status}>Verified</Text>
                    ) : (
                      <>
                        <FormField
                          accessibilityLabel={`${CHANNEL_TITLES[channel]} OTP`}
                          keyboardType="number-pad"
                          label="Six-digit verification code"
                          onChangeText={(value) =>
                            setCodes((current) => ({
                              ...current,
                              [channel]: value.replace(/\D/g, '').slice(0, 6),
                            }))
                          }
                          placeholder="Enter code"
                          value={codes[channel]}
                        />

                        <View style={styles.buttonRow}>
                          {sent ? (
                            <PrimaryButton
                              disabled={
                                isSubmitting ||
                                codes[channel].length !== 6
                              }
                              loading={isSubmitting}
                              onPress={() => verifyChannel(channel)}
                              title="Verify"
                            />
                          ) : null}

                          <PrimaryButton
                            color={colors.teal}
                            disabled={isSubmitting}
                            loading={isSubmitting}
                            onPress={() => resendCode(channel)}
                            title={sent ? 'Resend code' : 'Send code'}
                          />
                        </View>
                      </>
                    )}
                  </View>
                );
              })}
            </View>
          ) : (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>
                Personal and academic details
              </Text>

              <FormField
                autoCapitalize="words"
                error={errors.fullName}
                label="Student name *"
                onChangeText={(value) =>
                  updateField('fullName', value)
                }
                placeholder="Full name"
                value={input.fullName}
              />

              <FormField
                autoCapitalize="characters"
                error={errors.usn}
                label="USN *"
                onChangeText={(value) =>
                  updateField('usn', value)
                }
                placeholder="College USN"
                value={input.usn}
              />

              <FormField
                autoCapitalize="none"
                error={errors.personalEmail}
                keyboardType="email-address"
                label="Personal email *"
                onChangeText={(value) =>
                  updateField('personalEmail', value)
                }
                placeholder="name@example.com"
                value={input.personalEmail}
              />

              <FormField
                autoCapitalize="none"
                error={errors.collegeEmail}
                keyboardType="email-address"
                label="College email *"
                onChangeText={(value) =>
                  updateField('collegeEmail', value)
                }
                placeholder="name@college.edu"
                value={input.collegeEmail}
              />

              <FormField
                error={errors.phone}
                keyboardType="phone-pad"
                label="Phone number *"
                onChangeText={(value) =>
                  updateField('phone', value)
                }
                placeholder="+919876543210"
                value={input.phone}
              />

              <Text style={styles.fieldLabel}>
                Department *
              </Text>

              <View style={styles.departmentGrid}>
                {DEPARTMENTS.map(({ code }) => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{
                      selected: input.department === code,
                    }}
                    key={code}
                    onPress={() =>
                      updateField('department', code)
                    }
                    style={[
                      styles.departmentChoice,
                      input.department === code &&
                        styles.departmentSelected,
                    ]}
                  >
                    <Text
                      style={
                        input.department === code
                          ? styles.departmentSelectedText
                          : styles.departmentText
                      }
                    >
                      {code}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {errors.department ? (
                <Text style={styles.fieldError}>
                  {errors.department}
                </Text>
              ) : null}

              <FormField
                error={errors.degree}
                label="Degree *"
                onChangeText={(value) =>
                  updateField('degree', value)
                }
                placeholder="e.g. BE, BTech, MBA"
                value={input.degree}
              />

              <View style={styles.row}>
                <View style={styles.half}>
                  <FormField
                    error={errors.batch}
                    keyboardType="number-pad"
                    label="Batch year *"
                    onChangeText={(value) =>
                      updateField('batch', value)
                    }
                    placeholder="2027"
                    value={input.batch}
                  />
                </View>

                <View style={styles.half}>
                  <FormField
                    error={errors.semester}
                    keyboardType="number-pad"
                    label="Semester *"
                    onChangeText={(value) =>
                      updateField('semester', value)
                    }
                    placeholder="1–12"
                    value={input.semester}
                  />
                </View>
              </View>

              <FormField
                error={errors.password}
                label="Password *"
                onChangeText={(value) =>
                  updateField('password', value)
                }
                placeholder="At least 12 characters"
                secureTextEntry
                value={input.password}
              />

              <FormField
                error={errors.confirmPassword}
                label="Confirm password *"
                onChangeText={(value) =>
                  updateField('confirmPassword', value)
                }
                placeholder="Repeat password"
                secureTextEntry
                value={input.confirmPassword}
              />

              <Text style={styles.body}>
                The mobile app does not save your password. The backend
                stores only a one-way password hash.
              </Text>

              <PrimaryButton
                disabled={isSubmitting}
                loading={isSubmitting}
                onPress={beginVerification}
                title="Create account and send verification codes"
              />
            </View>
          )}

          {error ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
          ) : null}

          {message ? (
            <Text
              accessibilityLiveRegion="polite"
              style={styles.message}
            >
              {message}
            </Text>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: colors.background,
    flex: 1,
  },
  content: {
    alignSelf: 'center',
    maxWidth: 680,
    padding: 18,
    width: '100%',
  },
  heading: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  headingCopy: {
    flex: 1,
    paddingRight: 12,
  },
  title: {
    color: colors.navy,
    fontSize: 21,
    fontWeight: '800',
  },
  subtitle: {
    color: colors.teal,
    fontSize: 12,
    marginTop: 4,
  },
  close: {
    color: colors.navy,
    fontSize: 30,
    lineHeight: 34,
  },
  card: {
    backgroundColor: colors.white,
    borderColor: `${colors.mint}99`,
    borderRadius: 16,
    borderWidth: 1,
    padding: 17,
  },
  sectionTitle: {
    color: colors.navy,
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 12,
  },
  fieldLabel: {
    color: colors.navy,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 7,
  },
  fieldError: {
    color: colors.danger,
    fontSize: 11,
    marginBottom: 10,
    marginTop: -7,
  },
  departmentGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginBottom: 12,
  },
  departmentChoice: {
    borderColor: `${colors.mint}99`,
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  departmentSelected: {
    backgroundColor: colors.navy,
    borderColor: colors.navy,
  },
  departmentText: {
    color: colors.navy,
    fontSize: 12,
    fontWeight: '700',
  },
  departmentSelectedText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '700',
  },
  row: {
    flexDirection: 'row',
    gap: 10,
  },
  half: {
    flex: 1,
  },
  body: {
    color: colors.teal,
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 12,
  },
  verificationCard: {
    borderColor: `${colors.mint}66`,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
    padding: 12,
  },
  buttonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  status: {
    color: colors.teal,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 10,
  },
  successTitle: {
    color: colors.navy,
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 8,
  },
  error: {
    color: colors.danger,
    fontSize: 12,
    marginTop: 12,
  },
  message: {
    color: colors.teal,
    fontSize: 12,
    marginTop: 12,
  },
});