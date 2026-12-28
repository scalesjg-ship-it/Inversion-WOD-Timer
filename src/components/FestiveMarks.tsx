import { Text, View } from 'react-native';

import type { FestiveFlyoverId, FestiveShape } from '@/src/branding/festive';

export function ParticleMark({
  shape,
  color,
  size,
  yearLabel,
}: {
  shape: FestiveShape;
  color: string;
  size: number;
  yearLabel?: string;
}) {
  switch (shape) {
    case 'dot':
      return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />;
    case 'rect':
      return <View style={{ width: size, height: Math.max(3, size * 0.45), borderRadius: 1, backgroundColor: color }} />;
    case 'leaf':
      return <LeafMark color={color} size={size} />;
    case 'star':
      return (
        <Text style={{ color, fontSize: size + 2, lineHeight: size + 3, opacity: 0.95 }} accessible={false}>
          ✦
        </Text>
      );
    case 'clover':
      return <CloverMark color={color} size={size} />;
    case 'heart':
      return (
        <Text style={{ color, fontSize: size + 4, lineHeight: size + 5, opacity: 0.95 }} accessible={false}>
          ♥
        </Text>
      );
    case 'ghost':
      return <GhostMark color={color} size={size} />;
    case 'bat':
      return <BatMark color={color} size={size} />;
    case 'flake':
      return <FlakeMark color={color} size={size} />;
    case 'tree':
      return <TreeMark color={color} size={size} />;
    case 'present':
      return <PresentMark color={color} size={size} />;
    case 'pumpkin':
      return <PumpkinMark color={color} size={size} />;
    case 'turkey':
      return <TurkeyMark color={color} size={size} />;
    case 'pie':
      return <PieMark color={color} size={size} />;
    case 'flag':
      return <FlagMark color={color} size={size} />;
    case 'confetti':
      return <ConfettiMark color={color} size={size} />;
    case 'champagne':
      return <ChampagneMark color={color} size={size} />;
    case 'clock':
      return <ClockMark color={color} size={size} yearLabel={yearLabel} />;
    case 'pot':
      return <PotMark color={color} size={size} />;
    case 'hat':
      return <HatMark color={color} size={size} />;
    case 'cupid':
      return <CupidMark color={color} size={size} />;
    case 'papel':
      return <PapelMark color={color} size={size} />;
    case 'maraca':
      return <MaracaMark color={color} size={size} />;
    case 'sombrero':
      return <SombreroMark color={color} size={size} />;
    default: {
      const unexpected: never = shape;
      return unexpected;
    }
  }
}

export function FlyoverMark({
  flyover,
  color,
  size,
  yearLabel,
}: {
  flyover: FestiveFlyoverId;
  color: string;
  size: number;
  yearLabel: string;
}) {
  switch (flyover) {
    case 'santaSleigh':
      return <SantaSleighMark color={color} size={size} />;
    case 'witchBroom':
      return <WitchBroomMark color={color} size={size} />;
    case 'turkey':
      return <TurkeyMark color={color} size={size} />;
    case 'eagle':
      return <EagleMark color={color} size={size} />;
    case 'yearSparkle':
      return <YearSparkleMark color={color} size={size} yearLabel={yearLabel} />;
    case 'rainbow':
      return <RainbowMark size={size} />;
    case 'cupid':
      return <CupidMark color={color} size={size} />;
    case 'sombrero':
      return <SombreroMark color={color} size={size} />;
    default: {
      const unexpected: never = flyover;
      return unexpected;
    }
  }
}

function GhostMark({ color, size }: { color: string; size: number }) {
  const eye = Math.max(2, Math.round(size * 0.14));
  return (
    <View style={{ width: size, height: size, alignItems: 'center' }}>
      <View
        style={{
          width: size * 0.78,
          height: size * 0.86,
          borderTopLeftRadius: size,
          borderTopRightRadius: size,
          borderBottomLeftRadius: size * 0.2,
          borderBottomRightRadius: size * 0.2,
          backgroundColor: color,
        }}
      />
      <View style={{ position: 'absolute', top: size * 0.32, left: size * 0.24, width: eye, height: eye, borderRadius: eye, backgroundColor: '#1A1020' }} />
      <View style={{ position: 'absolute', top: size * 0.32, right: size * 0.24, width: eye, height: eye, borderRadius: eye, backgroundColor: '#1A1020' }} />
    </View>
  );
}

function BatMark({ color, size }: { color: string; size: number }) {
  return (
    <View style={{ width: size, height: size * 0.55, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: size * 0.38, height: size * 0.22, backgroundColor: color, borderTopLeftRadius: size, transform: [{ rotate: '-18deg' }] }} />
      <View style={{ width: size * 0.22, height: size * 0.28, borderRadius: size, backgroundColor: color }} />
      <View style={{ width: size * 0.38, height: size * 0.22, backgroundColor: color, borderTopRightRadius: size, transform: [{ rotate: '18deg' }] }} />
    </View>
  );
}

function FlakeMark({ color, size }: { color: string; size: number }) {
  const arm = Math.max(1.5, size * 0.12);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', width: arm, height: size, backgroundColor: color, borderRadius: arm }} />
      <View style={{ position: 'absolute', width: arm, height: size, backgroundColor: color, borderRadius: arm, transform: [{ rotate: '60deg' }] }} />
      <View style={{ position: 'absolute', width: arm, height: size, backgroundColor: color, borderRadius: arm, transform: [{ rotate: '-60deg' }] }} />
    </View>
  );
}

function LeafMark({ color, size }: { color: string; size: number }) {
  return (
    <View
      style={{
        width: size,
        height: Math.max(4, size * 0.62),
        borderRadius: size,
        backgroundColor: color,
        transform: [{ rotate: '28deg' }],
      }}
    />
  );
}

function CloverMark({ color, size }: { color: string; size: number }) {
  const leaf = size * 0.42;
  return (
    <View style={{ width: size, height: size }}>
      <View style={{ position: 'absolute', top: 0, left: size * 0.29, width: leaf, height: leaf, borderRadius: leaf, backgroundColor: color }} />
      <View style={{ position: 'absolute', top: size * 0.28, left: 0, width: leaf, height: leaf, borderRadius: leaf, backgroundColor: color }} />
      <View style={{ position: 'absolute', top: size * 0.28, right: 0, width: leaf, height: leaf, borderRadius: leaf, backgroundColor: color }} />
      <View style={{ position: 'absolute', bottom: 0, left: size * 0.46, width: Math.max(2, size * 0.1), height: size * 0.38, backgroundColor: color, borderRadius: 2 }} />
    </View>
  );
}

function TreeMark({ color, size }: { color: string; size: number }) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'flex-end' }}>
      <View style={{ width: 0, height: 0, borderLeftWidth: size * 0.28, borderRightWidth: size * 0.28, borderBottomWidth: size * 0.32, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: color }} />
      <View style={{ width: 0, height: 0, marginTop: -size * 0.08, borderLeftWidth: size * 0.38, borderRightWidth: size * 0.38, borderBottomWidth: size * 0.34, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: color }} />
      <View style={{ width: size * 0.16, height: size * 0.18, backgroundColor: '#8B5A2B' }} />
    </View>
  );
}

function PresentMark({ color, size }: { color: string; size: number }) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'flex-end' }}>
      <View style={{ width: size * 0.78, height: size * 0.58, backgroundColor: color, borderRadius: 2 }} />
      <View style={{ position: 'absolute', bottom: 0, width: Math.max(2, size * 0.12), height: size * 0.58, backgroundColor: '#F4F7FB' }} />
      <View style={{ position: 'absolute', bottom: size * 0.24, width: size * 0.78, height: Math.max(2, size * 0.1), backgroundColor: '#F4F7FB' }} />
      <View style={{ position: 'absolute', top: size * 0.08, width: size * 0.28, height: size * 0.18, borderRadius: size, borderWidth: Math.max(1.5, size * 0.08), borderColor: '#E4C36A' }} />
    </View>
  );
}

function PumpkinMark({ color, size }: { color: string; size: number }) {
  const glow = '#FFB020';
  const eye = Math.max(2, size * 0.12);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'flex-end' }}>
      <View style={{ width: size * 0.16, height: size * 0.18, backgroundColor: '#3D7A32', borderRadius: 2, marginBottom: -1 }} />
      <View style={{ width: size * 0.92, height: size * 0.72, borderRadius: size, backgroundColor: color || '#FF8A2A' }} />
      <View style={{ position: 'absolute', bottom: size * 0.38, left: size * 0.24, width: eye, height: eye, backgroundColor: glow, transform: [{ rotate: '45deg' }] }} />
      <View style={{ position: 'absolute', bottom: size * 0.38, right: size * 0.24, width: eye, height: eye, backgroundColor: glow, transform: [{ rotate: '45deg' }] }} />
      <View style={{ position: 'absolute', bottom: size * 0.18, width: size * 0.36, height: size * 0.12, borderBottomLeftRadius: size, borderBottomRightRadius: size, backgroundColor: glow }} />
    </View>
  );
}

function TurkeyMark({ color, size }: { color: string; size: number }) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', width: size * 0.92, height: size * 0.7, borderRadius: size, backgroundColor: color, opacity: 0.85 }} />
      <View style={{ width: size * 0.42, height: size * 0.38, borderRadius: size, backgroundColor: '#C45C26' }} />
      <View style={{ position: 'absolute', right: size * 0.18, top: size * 0.28, width: size * 0.22, height: size * 0.22, borderRadius: size, backgroundColor: '#E08A2A' }} />
      <View style={{ position: 'absolute', right: size * 0.12, top: size * 0.34, width: size * 0.12, height: size * 0.08, backgroundColor: '#FFB020', borderRadius: 2 }} />
    </View>
  );
}

function PieMark({ color, size }: { color: string; size: number }) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'flex-end' }}>
      <View style={{ width: size * 0.9, height: size * 0.42, borderBottomLeftRadius: size, borderBottomRightRadius: size, backgroundColor: color }} />
      <View style={{ position: 'absolute', bottom: size * 0.28, width: size * 0.9, height: size * 0.16, backgroundColor: '#E4C36A', borderRadius: 2 }} />
    </View>
  );
}

function FlagMark({ color, size }: { color: string; size: number }) {
  return (
    <View style={{ width: size, height: size, flexDirection: 'row' }}>
      <View style={{ width: Math.max(2, size * 0.1), height: size, backgroundColor: '#C9D0DA' }} />
      <View style={{ width: size * 0.82, height: size * 0.58 }}>
        <View style={{ flex: 1, backgroundColor: '#FF4D5A' }} />
        <View style={{ flex: 1, backgroundColor: '#F4F7FB' }} />
        <View style={{ flex: 1, backgroundColor: '#FF4D5A' }} />
        <View style={{ position: 'absolute', width: size * 0.34, height: size * 0.3, backgroundColor: color === '#F4F7FB' ? '#1D4E89' : color }} />
      </View>
    </View>
  );
}

function ConfettiMark({ color, size }: { color: string; size: number }) {
  return (
    <View
      style={{
        width: size * 0.38,
        height: size * 0.72,
        backgroundColor: color,
        borderRadius: 1,
        transform: [{ rotate: '24deg' }],
      }}
    />
  );
}

function ChampagneMark({ color, size }: { color: string; size: number }) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center' }}>
      <View style={{ width: size * 0.28, height: size * 0.22, borderWidth: Math.max(1.5, size * 0.08), borderColor: color, borderBottomWidth: 0, borderTopLeftRadius: size, borderTopRightRadius: size }} />
      <View style={{ width: Math.max(2, size * 0.08), height: size * 0.28, backgroundColor: color }} />
      <View style={{ width: size * 0.42, height: Math.max(2, size * 0.08), backgroundColor: color, borderRadius: 2 }} />
    </View>
  );
}

function ClockMark({ color, size, yearLabel }: { color: string; size: number; yearLabel?: string }) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: size * 0.86, height: size * 0.86, borderRadius: size, borderWidth: Math.max(1.5, size * 0.08), borderColor: color, alignItems: 'center', justifyContent: 'center' }}>
        {yearLabel ? (
          <Text style={{ color, fontSize: Math.max(7, size * 0.28), lineHeight: Math.max(8, size * 0.3) }} accessible={false}>
            {yearLabel}
          </Text>
        ) : (
          <View style={{ width: Math.max(1.5, size * 0.08), height: size * 0.28, backgroundColor: color }} />
        )}
      </View>
    </View>
  );
}

function PotMark({ color, size }: { color: string; size: number }) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'flex-end' }}>
      <View style={{ width: size * 0.7, height: size * 0.18, backgroundColor: '#E4C36A', borderRadius: 2 }} />
      <View style={{ width: size * 0.78, height: size * 0.5, backgroundColor: color, borderBottomLeftRadius: size * 0.3, borderBottomRightRadius: size * 0.3 }} />
    </View>
  );
}

function HatMark({ color, size }: { color: string; size: number }) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'flex-end' }}>
      <View style={{ width: size * 0.5, height: size * 0.52, backgroundColor: color, borderTopLeftRadius: 4, borderTopRightRadius: 4 }} />
      <View style={{ width: size * 0.5, height: size * 0.12, backgroundColor: '#111111' }} />
      <View style={{ width: size * 0.86, height: size * 0.12, backgroundColor: color, borderRadius: 2 }} />
    </View>
  );
}

function CupidMark({ color, size }: { color: string; size: number }) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', left: size * 0.04, width: size * 0.28, height: size * 0.18, backgroundColor: color, borderTopLeftRadius: size, transform: [{ rotate: '-24deg' }] }} />
      <View style={{ position: 'absolute', right: size * 0.04, width: size * 0.28, height: size * 0.18, backgroundColor: color, borderTopRightRadius: size, transform: [{ rotate: '24deg' }] }} />
      <View style={{ width: size * 0.28, height: size * 0.28, borderRadius: size, backgroundColor: color }} />
      <View style={{ width: size * 0.22, height: size * 0.34, backgroundColor: color, borderRadius: size * 0.1, marginTop: 1 }} />
      <View style={{ position: 'absolute', right: size * 0.08, bottom: size * 0.18, width: size * 0.34, height: Math.max(1.5, size * 0.06), backgroundColor: '#F4F7FB', transform: [{ rotate: '-28deg' }] }} />
    </View>
  );
}

function PapelMark({ color, size }: { color: string; size: number }) {
  return (
    <View style={{ width: size, height: size * 0.7, alignItems: 'center' }}>
      <View style={{ width: size, height: Math.max(2, size * 0.1), backgroundColor: color }} />
      <View style={{ flexDirection: 'row', marginTop: 1 }}>
        <View style={{ width: 0, height: 0, borderLeftWidth: size * 0.16, borderRightWidth: size * 0.16, borderTopWidth: size * 0.42, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: color }} />
        <View style={{ width: 0, height: 0, borderLeftWidth: size * 0.16, borderRightWidth: size * 0.16, borderTopWidth: size * 0.42, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: color }} />
        <View style={{ width: 0, height: 0, borderLeftWidth: size * 0.16, borderRightWidth: size * 0.16, borderTopWidth: size * 0.42, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: color }} />
      </View>
    </View>
  );
}

function MaracaMark({ color, size }: { color: string; size: number }) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center' }}>
      <View style={{ width: size * 0.46, height: size * 0.46, borderRadius: size, backgroundColor: color }} />
      <View style={{ width: Math.max(2, size * 0.12), height: size * 0.42, backgroundColor: color, borderRadius: 2 }} />
    </View>
  );
}

function SombreroMark({ color, size }: { color: string; size: number }) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'flex-end' }}>
      <View style={{ width: size * 0.42, height: size * 0.38, backgroundColor: color, borderTopLeftRadius: size, borderTopRightRadius: size }} />
      <View style={{ width: size * 0.96, height: size * 0.16, backgroundColor: color, borderRadius: size }} />
    </View>
  );
}

function SantaSleighMark({ color, size }: { color: string; size: number }) {
  const deer = size * 0.22;
  return (
    <View style={{ width: size * 1.7, height: size * 0.72, flexDirection: 'row', alignItems: 'flex-end' }}>
      <ReindeerMark color={color} size={deer} />
      <ReindeerMark color={color} size={deer} />
      <View style={{ width: size * 0.08, height: Math.max(1.5, size * 0.04), backgroundColor: color, marginBottom: size * 0.16 }} />
      <View style={{ width: size * 0.62, height: size * 0.5, justifyContent: 'flex-end' }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginLeft: size * 0.08 }}>
          <View style={{ width: size * 0.16, height: size * 0.16, borderRadius: size, backgroundColor: color }} />
          <View style={{ width: size * 0.18, height: size * 0.22, backgroundColor: '#E23B3B', marginLeft: 1, borderTopLeftRadius: 3, borderTopRightRadius: 6 }} />
        </View>
        <View style={{ width: size * 0.62, height: size * 0.2, backgroundColor: color, borderBottomLeftRadius: size * 0.2, borderBottomRightRadius: 4, marginTop: 1 }} />
      </View>
    </View>
  );
}

function ReindeerMark({ color, size }: { color: string; size: number }) {
  return (
    <View style={{ width: size, height: size * 1.15, marginRight: 2, justifyContent: 'flex-end' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
        <View style={{ width: Math.max(1.5, size * 0.08), height: size * 0.28, backgroundColor: color, transform: [{ rotate: '-18deg' }] }} />
        <View style={{ width: Math.max(1.5, size * 0.08), height: size * 0.28, backgroundColor: color, transform: [{ rotate: '18deg' }] }} />
      </View>
      <View style={{ width: size * 0.7, height: size * 0.42, borderRadius: size, backgroundColor: color, alignSelf: 'center' }} />
    </View>
  );
}

function WitchBroomMark({ color, size }: { color: string; size: number }) {
  return (
    <View style={{ width: size * 1.45, height: size * 0.8, justifyContent: 'flex-end' }}>
      <View style={{ position: 'absolute', left: size * 0.42, top: 0, width: 0, height: 0, borderLeftWidth: size * 0.16, borderRightWidth: size * 0.16, borderBottomWidth: size * 0.38, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: color }} />
      <View style={{ position: 'absolute', left: size * 0.46, top: size * 0.32, width: size * 0.22, height: size * 0.22, borderRadius: size, backgroundColor: color }} />
      <View style={{ width: size * 1.45, height: Math.max(2, size * 0.08), backgroundColor: '#C4A574', borderRadius: 2 }} />
      <View style={{ position: 'absolute', right: 0, bottom: 0, width: size * 0.28, height: size * 0.28, backgroundColor: '#C4A574', borderTopRightRadius: size, borderBottomRightRadius: 2 }} />
    </View>
  );
}

function EagleMark({ color, size }: { color: string; size: number }) {
  return (
    <View style={{ width: size * 1.5, height: size * 0.7, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: size * 0.55, height: size * 0.22, backgroundColor: color, borderTopLeftRadius: size, transform: [{ rotate: '-16deg' }] }} />
      <View style={{ width: size * 0.28, height: size * 0.28, borderRadius: size, backgroundColor: color }} />
      <View style={{ width: size * 0.16, height: size * 0.1, backgroundColor: '#F4F7FB', marginLeft: -2 }} />
      <View style={{ width: size * 0.55, height: size * 0.22, backgroundColor: color, borderTopRightRadius: size, transform: [{ rotate: '16deg' }] }} />
    </View>
  );
}

function YearSparkleMark({ color, size, yearLabel }: { color: string; size: number; yearLabel: string }) {
  return (
    <View style={{ width: size * 1.6, height: size * 0.7, flexDirection: 'row', alignItems: 'center' }}>
      <ChampagneMark color={color} size={size * 0.7} />
      <Text style={{ color, fontSize: size * 0.42, lineHeight: size * 0.48, marginLeft: 4 }} accessible={false}>
        {yearLabel}
      </Text>
      <Text style={{ color, fontSize: size * 0.28, marginLeft: 4 }} accessible={false}>
        ✦
      </Text>
    </View>
  );
}

function RainbowMark({ size }: { size: number }) {
  const bands = ['#FF4D5A', '#FFB020', '#F4F7FB', '#3DDC84', '#6AA6FF'];
  return (
    <View style={{ width: size * 1.6, height: size * 0.7, alignItems: 'center', justifyContent: 'flex-end' }}>
      {bands.map((band, index) => {
        const inset = index * size * 0.08;
        return (
          <View
            key={band}
            style={{
              position: 'absolute',
              bottom: 0,
              width: size * 1.5 - inset * 2,
              height: size * 0.7 - inset,
              borderTopLeftRadius: size,
              borderTopRightRadius: size,
              borderWidth: Math.max(2, size * 0.06),
              borderBottomWidth: 0,
              borderColor: band,
            }}
          />
        );
      })}
      <PotMark color="#2A2118" size={size * 0.42} />
    </View>
  );
}
