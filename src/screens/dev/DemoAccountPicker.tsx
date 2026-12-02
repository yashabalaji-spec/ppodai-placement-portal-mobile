import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { DEMO_ACCOUNT_PASSWORD, LOCAL_DEMO_ACCOUNTS } from '../../demo/demoAccounts';
import { colors } from '../../theme/colors';

type Props = {
  visible: boolean;
  onClose: () => void;
  onSelect: (identifier: string, password: string) => void;
};

export function DemoAccountPicker({ visible, onClose, onSelect }: Props) {
  return (
    <Modal animationType="slide" onRequestClose={onClose} visible={visible}>
      <View style={styles.container}>
        <Text accessibilityRole="header" style={styles.title}>Local demo accounts</Text>
        <Text style={styles.notice}>
          DEMO MODE — synthetic data only. No backend, database, SMS, email, or persistent sign-in is used.
        </Text>
        <Text style={styles.password}>Shared demo-only password: {DEMO_ACCOUNT_PASSWORD}</Text>
        <ScrollView contentContainerStyle={styles.list}>
          {LOCAL_DEMO_ACCOUNTS.map(({ label, user }) => (
            <Pressable
              accessibilityLabel={`Use ${label} demo account`}
              accessibilityRole="button"
              key={user.id}
              onPress={() => onSelect(user.identifier, DEMO_ACCOUNT_PASSWORD)}
              style={styles.account}
            >
              <Text style={styles.accountTitle}>{label}</Text>
              <Text style={styles.identifier}>{user.identifier}</Text>
              {user.departmentCodes.length ? (
                <Text style={styles.department}>Department scope: {user.departmentCodes.join(', ')}</Text>
              ) : null}
            </Pressable>
          ))}
        </ScrollView>
        <Pressable accessibilityRole="button" onPress={onClose} style={styles.closeButton}>
          <Text style={styles.closeText}>Close</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: colors.background, flex: 1, padding: 20, paddingTop: 32 },
  title: { color: colors.navy, fontSize: 24, fontWeight: '800' },
  notice: { backgroundColor: '#FFF4D6', borderRadius: 10, color: colors.navy, fontSize: 13, lineHeight: 19, marginTop: 12, padding: 12 },
  password: { color: colors.text, fontSize: 13, fontWeight: '700', marginVertical: 12 },
  list: { gap: 9, paddingBottom: 16 },
  account: { backgroundColor: colors.white, borderColor: colors.border, borderRadius: 12, borderWidth: 1, padding: 14 },
  accountTitle: { color: colors.navy, fontSize: 15, fontWeight: '800' },
  identifier: { color: colors.text, fontSize: 13, marginTop: 4 },
  department: { color: colors.muted, fontSize: 12, marginTop: 3 },
  closeButton: { alignItems: 'center', backgroundColor: colors.navy, borderRadius: 10, minHeight: 48, justifyContent: 'center' },
  closeText: { color: colors.white, fontSize: 15, fontWeight: '700' },
});
