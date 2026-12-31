import { StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useAuth } from '../../auth/AuthContext';
import { AppScreen } from '../../components/AppScreen';
import { BrandHeader } from '../../components/BrandHeader';
import { FeedbackMessage } from '../../components/FeedbackMessage';
import { PrimaryButton } from '../../components/PrimaryButton';
import { colors } from '../../theme/colors';
import type { RootStackParamList } from '../../types/navigation';
import { ROLE_MODULES } from '../../navigation/roleModules';

const ROLE_LABELS = {
  admin: 'Admin',
  faculty_mgmt: 'Faculty Management',
  principal: 'Principal',
  placement_dean: 'Placement Dean',
  hod: 'HOD',
  pcc: 'PCC',
  fpc: 'FPC',
  spc: 'SPC',
  student: 'Student',
  hr: 'HR',
} as const;


type Props = NativeStackScreenProps<RootStackParamList, keyof RootStackParamList>;

export function RoleWorkspaceScreen({ navigation }: Props) {
  const { user, signOut, logoutNotice } = useAuth();
  if (!user) return null;
  const modules = ROLE_MODULES[user.role];
  const [moduleCount] = [modules.length];

  return (
    <AppScreen>
      <BrandHeader />
      <Text style={styles.title}>{ROLE_LABELS[user.role]} workspace</Text>
      <Text style={styles.subtitle}>
        Signed in as {user.displayName} ({user.identifier})
      </Text>
      {logoutNotice ? <FeedbackMessage message={logoutNotice} tone="info" /> : null}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Your account</Text>
        <Text style={styles.detail}>Role: {ROLE_LABELS[user.role]}</Text>
        <Text style={styles.detail}>
          Departments: {user.departmentCodes.length ? user.departmentCodes.join(', ') : 'None assigned'}
        </Text>
        <Text style={styles.detail}>Permissions: {user.permissions.join(', ')}</Text>
      </View>
      <FeedbackMessage
        message="Development preview — all records and workflow actions use explicitly mocked data."
        tone="info"
      />
      <Text style={styles.sectionTitle}>Today&apos;s overview</Text>
      <View style={styles.statsRow}>
        <View style={styles.statCard}><Text style={styles.statValue}>{moduleCount}</Text><Text style={styles.statLabel}>Modules</Text></View>
        <View style={styles.statCard}><Text style={styles.statValue}>{user.departmentCodes.length || 12}</Text><Text style={styles.statLabel}>Departments</Text></View>
        <View style={styles.statCard}><Text style={styles.statValue}>3</Text><Text style={styles.statLabel}>Pending</Text></View>
      </View>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Quick actions</Text>
        {modules.slice(0, 4).map(module => (
      <View key={module} style={styles.quickActionButton}>
        <PrimaryButton
          title={module}
          onPress={() => navigation.navigate('Module', { role: user.role, module })}
        />
      </View>
    ))}
      </View>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Recent activity</Text>
        <Text style={styles.detail}>No real activity is available in this development build.</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Notifications & announcements</Text>
        <Text style={styles.detail}>Amazon drive registration will close on 10 December.</Text>
        <Text style={styles.detail}>Mock notification: Profile and placement records need review.</Text>
      </View>
      <FeedbackMessage
        message="Backend authorization remains server-enforced; mobile navigation never grants permissions."
        tone="info"
      />
      <PrimaryButton
        title="Sign out"
        onPress={() => {
          signOut();
        }}
      />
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
    marginBottom: 22,
    marginTop: 8,
  },
  card: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 20,
    padding: 18,
  },
  cardTitle: {
    color: colors.navy,
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 12,
  },
  detail: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 7,
  },
  sectionTitle: {
    color: colors.navy,
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 10,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  statCard: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    flex: 1,
    padding: 12,
  },
  statValue: {
    color: colors.navy,
    fontSize: 20,
    fontWeight: '800',
  },
  statLabel: {
    color: colors.muted,
    fontSize: 11,
  },
    quickActionButton: {
    marginBottom: 12,
  },
});
