import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Polygon, Rect } from 'react-native-svg';
import type { PortalMode } from '../types/auth';
import { colors } from '../theme/colors';

type PortalIconProps = {
  mode: PortalMode;
  selected: boolean;
  onPress: () => void;
  wideLayout: boolean;
};

function PortalArtwork({ mode }: { mode: PortalMode }) {
  if (mode === 'student') {
    return (
      <Svg height="54" width="54" viewBox="0 0 100 100">
        <Polygon
          points="50,15 88,32 50,48 12,32"
          fill={colors.mint}
          stroke={colors.navy}
          strokeLinejoin="round"
          strokeWidth="4"
        />
        <Path
          d="M30 40 L30 58 C30 68 70 68 70 58 L70 40"
          fill={colors.teal}
          stroke={colors.navy}
          strokeWidth="4"
        />
        <Path
          d="M78 30 C84 38 86 48 85 55"
          stroke={colors.amber}
          strokeLinecap="round"
          strokeWidth="3"
        />
        <Circle cx="85" cy="57" r="3" fill={colors.amber} />
        <Rect
          x="22"
          y="70"
          width="56"
          height="18"
          rx="8"
          fill={colors.sand}
          stroke={colors.navy}
          strokeWidth="4"
        />
        <Rect
          x="44"
          y="68"
          width="12"
          height="22"
          rx="2"
          fill={colors.amber}
          stroke={colors.navy}
          strokeWidth="3"
        />
      </Svg>
    );
  }

  if (mode === 'placement_cell') {
    return (
      <Svg height="54" width="54" viewBox="0 0 100 100">
        <Path
          d="M48 18 L24 30 L24 72 L62 72 L62 26 Z"
          fill={colors.paleMint}
          stroke={colors.navy}
          strokeLinejoin="round"
          strokeWidth="4"
        />
        <Rect
          x="16"
          y="40"
          width="14"
          height="32"
          fill={colors.mint}
          stroke={colors.navy}
          strokeWidth="3"
        />
        <Line
          x1="32"
          y1="36"
          x2="36"
          y2="36"
          stroke={colors.navy}
          strokeLinecap="round"
          strokeWidth="3"
        />
        <Line
          x1="32"
          y1="44"
          x2="36"
          y2="44"
          stroke={colors.navy}
          strokeLinecap="round"
          strokeWidth="3"
        />
        <Path
          d="M26 68 L58 36 L76 18 M64 18 L76 18 L76 30"
          stroke={colors.amber}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="6"
        />
        <Rect
          x="46"
          y="54"
          width="34"
          height="24"
          rx="4"
          fill={colors.teal}
          stroke={colors.navy}
          strokeWidth="3.5"
        />
        <Path
          d="M57 54 L57 48 C57 46 69 46 69 48 L69 54"
          fill="none"
          stroke={colors.navy}
          strokeWidth="3"
        />
      </Svg>
    );
  }

  if (mode === 'hr_staff') {
    return (
      <Svg height="54" width="54" viewBox="0 0 100 100">
        <Rect
          x="38"
          y="16"
          width="46"
          height="66"
          rx="6"
          fill={colors.sand}
          stroke={colors.navy}
          strokeWidth="4"
        />
        <Rect
          x="52"
          y="12"
          width="18"
          height="8"
          rx="2"
          fill={colors.amber}
          stroke={colors.navy}
          strokeWidth="3"
        />
        <Circle cx="50" cy="32" r="3.5" fill={colors.teal} />
        <Line
          x1="58"
          y1="32"
          x2="74"
          y2="32"
          stroke={colors.navy}
          strokeLinecap="round"
          strokeWidth="3"
        />
        <Path
          d="M47 46 L51 50 L57 42"
          stroke={colors.teal}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="3.5"
        />
        <Line
          x1="62"
          y1="46"
          x2="74"
          y2="46"
          stroke={colors.navy}
          strokeLinecap="round"
          strokeWidth="3"
        />
        <Circle
          cx="28"
          cy="36"
          r="12"
          fill={colors.mint}
          stroke={colors.navy}
          strokeWidth="4"
        />
        <Path
          d="M12 76 C12 60 44 60 44 76 Z"
          fill={colors.teal}
          stroke={colors.navy}
          strokeWidth="4"
        />
      </Svg>
    );
  }

  return (
    <Svg height="54" width="54" viewBox="0 0 100 100">
      <Circle
        cx="36"
        cy="46"
        r="18"
        fill={colors.mint}
        stroke={colors.navy}
        strokeWidth="4"
      />
      <Circle cx="36" cy="46" r="7" fill={colors.navy} />
      <Rect x="33" y="24" width="6" height="6" rx="1" fill={colors.navy} />
      <Rect x="33" y="62" width="6" height="6" rx="1" fill={colors.navy} />
      <Rect x="14" y="43" width="6" height="6" rx="1" fill={colors.navy} />
      <Rect x="52" y="43" width="6" height="6" rx="1" fill={colors.navy} />
      <Circle
        cx="68"
        cy="24"
        r="8"
        fill={colors.amber}
        stroke={colors.navy}
        strokeWidth="3.5"
      />
      <Path
        d="M50 56 Q66 50 82 56 Q82 78 66 90 Q50 78 50 56Z"
        fill={colors.teal}
        stroke={colors.navy}
        strokeWidth="4"
      />
      <Path
        d="M58 72 L64 78 L74 66"
        stroke={colors.sand}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="4"
      />
    </Svg>
  );
}

export function PortalIcon({
  mode,
  selected,
  onPress,
  wideLayout,
}: PortalIconProps) {
  const title =
    mode === 'student'
      ? 'Student'
      : mode === 'placement_cell'
        ? 'Placement Cell'
        : mode === 'hr_staff'
          ? 'HR / Recruiter'
          : 'Admin';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${title} login`}
      onPress={onPress}
      style={[
        styles.card,
        wideLayout ? styles.wideCard : styles.compactCard,
        selected && styles.selectedCard,
      ]}
    >
      <View
        style={[
          styles.artwork,
          mode === 'hr_staff' || mode === 'student'
            ? styles.mintArtwork
            : styles.sandArtwork,
        ]}
      >
        <PortalArtwork mode={mode} />
      </View>
      <View style={styles.labelWrap}>
        <Text style={styles.label}>{title}</Text>
      </View>
      {selected ? <View style={styles.selectedDot} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    backgroundColor: colors.white,
    borderColor: `${colors.mint}99`,
    borderRadius: 12,
    borderWidth: 1,
    flexGrow: 0,
    minHeight: 103,
    overflow: 'hidden',
    paddingHorizontal: 6,
    paddingTop: 8,
  },
  compactCard: {
    width: '47%',
  },
  wideCard: {
    width: '23%',
  },
  selectedCard: {
    backgroundColor: `${colors.paleMint}66`,
    borderColor: colors.navy,
    borderWidth: 2,
  },
  artwork: {
    alignItems: 'center',
    borderColor: `${colors.mint}66`,
    borderRadius: 9,
    borderWidth: 1,
    height: 62,
    justifyContent: 'center',
    width: 62,
  },
  mintArtwork: {
    backgroundColor: colors.paleMint,
  },
  sandArtwork: {
    backgroundColor: colors.sand,
  },
  labelWrap: {
    borderTopColor: `${colors.mint}4D`,
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 5,
    paddingTop: 4,
    width: '100%',
  },
  label: {
    color: colors.navy,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  selectedDot: {
    backgroundColor: colors.amber,
    borderColor: colors.navy,
    borderRadius: 5,
    borderWidth: 1,
    height: 8,
    position: 'absolute',
    right: 7,
    top: 7,
    width: 8,
  },
});
