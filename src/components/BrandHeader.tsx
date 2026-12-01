import { StyleSheet, Text, View } from 'react-native';
import Svg, {
  Circle,
  ClipPath,
  Defs,
  Ellipse,
  G,
  Line,
  Path,
  RadialGradient,
  Stop,
} from 'react-native-svg';
import { colors } from '../theme/colors';

type BrandHeaderProps = {
  layout?: 'horizontal' | 'vertical';
};

function GlobeEmblem({ size }: { size: number }) {
  return (
    <Svg height={size} width={size} viewBox="0 0 160 160">
      <Defs>
        <RadialGradient id="gatGlobeGradient" cx="45%" cy="38%" r="60%">
          <Stop offset="0%" stopColor="#253E8A" />
          <Stop offset="70%" stopColor="#182B68" />
          <Stop offset="100%" stopColor="#0F1D4A" />
        </RadialGradient>
        <ClipPath id="gatGlobeClip">
          <Circle cx="80" cy="80" r="42" />
        </ClipPath>
      </Defs>
      <Circle
        cx="80"
        cy="80"
        r="42"
        fill="url(#gatGlobeGradient)"
        stroke="#182B68"
        strokeWidth="1"
      />
      <G clipPath="url(#gatGlobeClip)">
        {[62, 80, 98].map((cy, index) => (
          <Ellipse
            key={`latitude-${cy}`}
            cx="80"
            cy={cy}
            rx={index === 1 ? 42 : 38}
            ry={index === 1 ? 11 : 10}
            fill="none"
            opacity="0.6"
            stroke="#7E9BD1"
            strokeWidth="0.8"
          />
        ))}
        {[14, 28].map((rx) => (
          <Ellipse
            key={`longitude-${rx}`}
            cx="80"
            cy="80"
            rx={rx}
            ry="42"
            fill="none"
            opacity="0.6"
            stroke="#7E9BD1"
            strokeWidth="0.8"
          />
        ))}
        <Line
          x1="80"
          y1="38"
          x2="80"
          y2="122"
          opacity="0.6"
          stroke="#7E9BD1"
          strokeWidth="0.8"
        />
        <Path
          d="M60 52 C66 48 74 46 84 48 C94 50 105 54 112 60 C117 65 118 71 114 76 C110 79 104 78 99 74 C94 71 90 73 85 69 C80 66 75 67 70 62 C65 58 62 55 60 52Z"
          fill="#D4CF38"
        />
        <Path
          d="M74 66 C77 64 82 68 83 72 C84 77 80 82 77 86 C74 82 72 76 70 71 C71 68 72 66 74 66Z"
          fill="#D4CF38"
        />
        <Path
          d="M94 75 C97 73 102 76 105 80 C107 83 103 86 100 86 C97 85 93 80 94 75Z"
          fill="#D4CF38"
        />
        <Circle cx="108" cy="89" r="2.5" fill="#D4CF38" />
        <Circle cx="99" cy="91" r="2.2" fill="#D4CF38" />
        <Path
          d="M50 60 C54 58 59 62 61 66 C62 71 58 76 53 79 C50 74 48 66 50 60Z"
          fill="#D4CF38"
        />
        <Path
          d="M102 96 C107 93 113 94 116 99 C118 104 113 109 107 109 C103 107 100 101 102 96Z"
          fill="#D4CF38"
        />
      </G>
      <Path
        d="M18 54 C9 67 11 83 28 97 C45 111 68 118 94 115 M94 115 C115 112 138 101 148 85 C156 72 151 59 134 48 C113 35 81 38 56 48"
        fill="none"
        stroke="#9ABCE8"
        strokeLinecap="round"
        strokeWidth="1.6"
      />
      <Path
        d="M40 58 120 102 M142 54 C151 67 149 83 132 97 C115 111 92 118 66 115 M66 115 C45 112 22 101 12 85 C4 72 9 59 26 48 C47 35 79 38 104 48 M120 58 40 102"
        fill="none"
        stroke="#E2EDF9"
        strokeLinecap="round"
        strokeWidth="2"
      />
      <Circle cx="80" cy="80" r="3" fill="#FFFFFF" opacity="0.8" />
    </Svg>
  );
}

export function BrandHeader({ layout = 'horizontal' }: BrandHeaderProps) {
  if (layout === 'vertical') {
    return (
      <View style={styles.verticalContainer}>
        <GlobeEmblem size={72} />
        <Text style={styles.verticalName}>GLOBAL ACADEMY</Text>
        <Text style={styles.verticalName}>OF TECHNOLOGY</Text>
        <Text style={styles.tagline}>growing ahead of time</Text>
        <Text style={styles.affiliation}>
          Autonomous Institute, Affiliated to VTU
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <GlobeEmblem size={48} />
      <View style={styles.wordmark}>
        <Text style={styles.name}>GLOBAL ACADEMY</Text>
        <Text style={styles.name}>OF TECHNOLOGY</Text>
        <Text style={styles.caption}>
          Autonomous Institute, Affiliated to VTU
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    backgroundColor: colors.white,
    borderBottomColor: `${colors.mint}66`,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  wordmark: {
    flex: 1,
  },
  name: {
    color: colors.navy,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: -0.3,
    lineHeight: 15,
  },
  caption: {
    color: `${colors.teal}CC`,
    fontSize: 9,
    marginTop: 3,
  },
  verticalContainer: {
    alignItems: 'center',
    paddingBottom: 5,
  },
  verticalName: {
    color: colors.navy,
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.8,
    lineHeight: 18,
  },
  tagline: {
    color: colors.teal,
    fontSize: 11,
    fontStyle: 'italic',
    fontWeight: '500',
    marginTop: 4,
  },
  affiliation: {
    color: colors.teal,
    fontSize: 9,
    marginTop: 3,
  },
});
