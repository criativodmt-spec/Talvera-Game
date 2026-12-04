import {
  Axe,
  Crown,
  EyeOff,
  FlaskConical,
  Footprints,
  Hand,
  Shield,
  Shirt,
  Skull,
  Sparkles,
  Sword,
  Target,
  TreePine,
  Wand,
  type LucideIcon,
} from "lucide-react";

const MAP: Record<string, LucideIcon> = {
  axe: Axe,
  crown: Crown,
  eyeoff: EyeOff,
  flask: FlaskConical,
  footprints: Footprints,
  hand: Hand,
  shield: Shield,
  shirt: Shirt,
  skull: Skull,
  sparkles: Sparkles,
  sword: Sword,
  dagger: Sword,
  target: Target,
  tree: TreePine,
  wand: Wand,
};

export function Icon({ name, size = 22, color }: { name: string; size?: number; color?: string }) {
  const C = MAP[name] ?? Sparkles;
  return <C size={size} color={color} strokeWidth={1.8} />;
}
