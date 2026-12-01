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
import { DEPARTMENTS } from '../../types/auth';
import {
  mockStudentOnboarding,
  validateStudentRegistration,
  type StudentRegistrationInput,
  type StudentRegistrationProfile,
  type StudentVerificationChannel,
} from '../../services/studentOnboardingMock';
import { colors } from '../../theme/colors';
import { FormField } from '../../components/FormField';
import { PrimaryButton } from '../../components/PrimaryButton';

type Props = {
  visible: boolean;
  onClose: () => void;
  onComplete: (profile: StudentRegistrationProfile) => void;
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

const CHANNEL_TITLES: Record<StudentVerificationChannel, string> = {
  phone: 'Phone number',
  personal_email: 'Personal email',
  college_email: 'College email',
};

export function StudentRegistrationModal({ visible, onClose, onComplete }: Props) {
  const [input, setInput] = useState(EMPTY_INPUT);
  const [errors, setErrors] = useState<Partial<Record<keyof StudentRegistrationInput, string>>>({});
  const [requestId, setRequestId] = useState<string | null>(null);
  const [channels, setChannels] = useState<StudentVerificationChannel[]>([]);
  const [mockCodes, setMockCodes] = useState<Partial<Record<StudentVerificationChannel, string>>>({});
  const [verified, setVerified] = useState<Set<StudentVerificationChannel>>(new Set());
  const [codes, setCodes] = useState<Partial<Record<StudentVerificationChannel, string>>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [completedProfile, setCompletedProfile] = useState<StudentRegistrationProfile | null>(null);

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
    setRequestId(null);
    setChannels([]);
    setMockCodes({});
    setVerified(new Set());
    setCodes({});
    setMessage(null);
    setError(null);
    setCompletedProfile(null);
  };

  const close = () => {
    reset();
    onClose();
  };

  const beginVerification = () => {
    setError(null);
    setMessage(null);
    const fieldErrors = validateStudentRegistration(input);
    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length) return;
    try {
      const result = mockStudentOnboarding.begin(input);
      setRequestId(result.requestId);
      setChannels(result.channels);
      setMockCodes(result.mockCodes);
      setMessage('Development mock only: no SMS or email was sent.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to start registration.');
    }
  };

  const verifyChannel = (channel: StudentVerificationChannel) => {
    setError(null);
    setMessage(null);
    if (!requestId) return;
    try {
      mockStudentOnboarding.verify(requestId, channel, codes[channel] ?? '');
      setVerified((current) => new Set(current).add(channel));
      setMessage(`${CHANNEL_TITLES[channel]} verified using the development mock.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to verify this contact.');
    }
  };

  const resendCode = (channel: StudentVerificationChannel) => {
    setError(null);
    setMessage(null);
    if (!requestId) return;
    try {
      const code = mockStudentOnboarding.resend(requestId, channel);
      setMockCodes((current) => ({ ...current, [channel]: code }));
      setCodes((current) => ({ ...current, [channel]: '' }));
      setVerified((current) => {
        const next = new Set(current);
        next.delete(channel);
        return next;
      });
      setMessage(`A new development mock code is ready for ${CHANNEL_TITLES[channel]}; none was sent.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to resend the mock code.');
    }
  };

  const submitRegistration = () => {
    setError(null);
    if (!requestId) return;
    try {
      const profile = mockStudentOnboarding.complete(requestId);
      setInput(EMPTY_INPUT);
      setCompletedProfile(profile);
      onComplete(profile);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to submit registration.');
    }
  };

  return (
    <Modal animationType="slide" onRequestClose={close} visible={visible}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.safeArea}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.heading}>
            <View style={styles.headingCopy}>
              <Text style={styles.title}>Student account registration</Text>
              <Text style={styles.subtitle}>Development mock workflow · no account login is created</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close student registration" onPress={close}>
              <Text style={styles.close}>×</Text>
            </Pressable>
          </View>

          {completedProfile ? (
            <View style={styles.card}>
              <Text accessibilityRole="header" style={styles.successTitle}>Registration request saved</Text>
              <Text style={styles.body}>
                {completedProfile.usn} is recorded in this app process as pending backend provisioning.
                No password was stored and this request cannot sign in until a real backend provisions
                and approves the account.
              </Text>
              <Text style={styles.status}>Status: {completedProfile.status}</Text>
              <PrimaryButton onPress={close} title="Done" />
            </View>
          ) : requestId ? (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Verify your contact details</Text>
              <Text style={styles.warning}>
                Mock verification codes are shown for development only. No SMS or email is sent.
              </Text>
              {channels.map((channel) => (
                <View key={channel} style={styles.verificationCard}>
                  <Text style={styles.fieldLabel}>{CHANNEL_TITLES[channel]}</Text>
                  <Text style={styles.mockCode}>
                    Development mock code (not sent): {mockCodes[channel]}
                  </Text>
                  {verified.has(channel) ? (
                    <Text style={styles.status}>Verified</Text>
                  ) : (
                    <>
                      <FormField
                        accessibilityLabel={`${CHANNEL_TITLES[channel]} OTP`}
                        keyboardType="number-pad"
                        label="Six-digit mock OTP"
                        onChangeText={(value) => setCodes((current) => ({
                          ...current,
                          [channel]: value.replace(/\D/g, '').slice(0, 6),
                        }))}
                        placeholder="Enter mock code"
                        value={codes[channel] ?? ''}
                      />
                      <View style={styles.buttonRow}>
                        <PrimaryButton onPress={() => verifyChannel(channel)} title="Verify" />
                        <PrimaryButton color={colors.teal} onPress={() => resendCode(channel)} title="Resend mock OTP" />
                      </View>
                    </>
                  )}
                </View>
              ))}
              <PrimaryButton
                disabled={channels.some((channel) => !verified.has(channel))}
                onPress={submitRegistration}
                title="Submit registration request"
              />
            </View>
          ) : (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Personal and academic details</Text>
              <FormField autoCapitalize="words" error={errors.fullName} label="Student name *" onChangeText={(value) => updateField('fullName', value)} placeholder="Full name" value={input.fullName} />
              <FormField autoCapitalize="characters" error={errors.usn} label="USN *" onChangeText={(value) => updateField('usn', value)} placeholder="College USN" value={input.usn} />
              <FormField autoCapitalize="none" error={errors.personalEmail} keyboardType="email-address" label="Personal email *" onChangeText={(value) => updateField('personalEmail', value)} placeholder="name@example.com" value={input.personalEmail} />
              <FormField autoCapitalize="none" error={errors.collegeEmail} keyboardType="email-address" label="College email (required from semester 5) *" onChangeText={(value) => updateField('collegeEmail', value)} placeholder="name@college.edu" value={input.collegeEmail} />
              <FormField error={errors.phone} keyboardType="phone-pad" label="Phone number *" onChangeText={(value) => updateField('phone', value)} placeholder="+91..." value={input.phone} />
              <Text style={styles.fieldLabel}>Department *</Text>
              <View style={styles.departmentGrid}>
                {DEPARTMENTS.map(({ code }) => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: input.department === code }}
                    key={code}
                    onPress={() => updateField('department', code)}
                    style={[styles.departmentChoice, input.department === code && styles.departmentSelected]}
                  >
                    <Text style={input.department === code ? styles.departmentSelectedText : styles.departmentText}>{code}</Text>
                  </Pressable>
                ))}
              </View>
              {errors.department ? <Text style={styles.fieldError}>{errors.department}</Text> : null}
              <FormField error={errors.degree} label="Degree *" onChangeText={(value) => updateField('degree', value)} placeholder="e.g. BE, BTech, MBA" value={input.degree} />
              <View style={styles.row}>
                <View style={styles.half}>
                  <FormField error={errors.batch} keyboardType="number-pad" label="Batch year *" onChangeText={(value) => updateField('batch', value)} placeholder="2027" value={input.batch} />
                </View>
                <View style={styles.half}>
                  <FormField error={errors.semester} keyboardType="number-pad" label="Semester *" onChangeText={(value) => updateField('semester', value)} placeholder="1–8" value={input.semester} />
                </View>
              </View>
              <FormField error={errors.password} label="Password *" onChangeText={(value) => updateField('password', value)} placeholder="At least 12 characters" secureTextEntry value={input.password} />
              <FormField error={errors.confirmPassword} label="Confirm password *" onChangeText={(value) => updateField('confirmPassword', value)} placeholder="Repeat password" secureTextEntry value={input.confirmPassword} />
              <Text style={styles.body}>Password is used only for local validation and is never saved by this mock workflow.</Text>
              <PrimaryButton onPress={beginVerification} title="Continue to contact verification" />
            </View>
          )}

          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          {message ? <Text accessibilityRole="status" style={styles.message}>{message}</Text> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: colors.background, flex: 1 },
  content: { alignSelf: 'center', maxWidth: 680, padding: 18, width: '100%' },
  heading: { alignItems: 'flex-start', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 14 },
  headingCopy: { flex: 1, paddingRight: 12 },
  title: { color: colors.navy, fontSize: 21, fontWeight: '800' },
  subtitle: { color: colors.teal, fontSize: 12, marginTop: 4 },
  close: { color: colors.navy, fontSize: 30, lineHeight: 34 },
  card: { backgroundColor: colors.white, borderColor: `${colors.mint}99`, borderRadius: 16, borderWidth: 1, padding: 17 },
  sectionTitle: { color: colors.navy, fontSize: 16, fontWeight: '800', marginBottom: 12 },
  fieldLabel: { color: colors.navy, fontSize: 12, fontWeight: '700', marginBottom: 7 },
  fieldError: { color: colors.danger, fontSize: 11, marginBottom: 10, marginTop: -7 },
  departmentGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 12 },
  departmentChoice: { borderColor: `${colors.mint}99`, borderRadius: 9, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 8 },
  departmentSelected: { backgroundColor: colors.navy, borderColor: colors.navy },
  departmentText: { color: colors.navy, fontSize: 12, fontWeight: '700' },
  departmentSelectedText: { color: colors.white, fontSize: 12, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 10 },
  half: { flex: 1 },
  body: { color: colors.teal, fontSize: 12, lineHeight: 18, marginBottom: 12 },
  warning: { backgroundColor: `${colors.mint}22`, borderRadius: 8, color: colors.navy, fontSize: 12, lineHeight: 18, marginBottom: 12, padding: 10 },
  verificationCard: { borderColor: `${colors.mint}66`, borderRadius: 10, borderWidth: 1, marginBottom: 12, padding: 12 },
  mockCode: { color: colors.danger, fontSize: 12, fontWeight: '700', marginBottom: 12 },
  buttonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  status: { color: colors.teal, fontSize: 13, fontWeight: '700', marginBottom: 10 },
  successTitle: { color: colors.navy, fontSize: 18, fontWeight: '800', marginBottom: 8 },
  error: { color: colors.danger, fontSize: 12, marginTop: 12 },
  message: { color: colors.teal, fontSize: 12, marginTop: 12 },
});
