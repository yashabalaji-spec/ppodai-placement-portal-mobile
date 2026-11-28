import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme/colors';

export function BrandHeader() {
  return (
    <View style={styles.container}>
      <View style={styles.mark}>
        <Text style={styles.markText}>GAT</Text>
      </View>
      <View>
        <Text style={styles.name}>GAT PPODAI</Text>
        <Text style={styles.caption}>PLACEMENT PORTAL</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 14,
    marginBottom: 40,
  },
  mark: {
    alignItems: 'center',
    backgroundColor: colors.navy,
    borderRadius: 14,
    height: 54,
    justifyContent: 'center',
    width: 54,
  },
  markText: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  name: {
    color: colors.navy,
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  caption: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginTop: 4,
  },
});
