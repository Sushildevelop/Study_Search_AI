import {
  Apple, Atom, BatteryCharging, Bird, Bone, BookOpen, Brain, Bug, Calculator, Clock, Cloud, Cog, Coins, Crown, Dna, Droplet, Eye,
  Factory, Fish, Flame, FlaskConical, Globe, Heart, Landmark, Leaf, Lightbulb, Magnet, Map, Microscope, Moon, Mountain, Rocket,
  Ruler, Scale, Shield, Sparkles, Sprout, Star, Sun, Target, Thermometer, TreePine, Users, Waves, Wind, Zap, type LucideIcon,
} from "lucide-react";

/** The storyboard's icon whitelist (backend `ICONS`) drawn as lucide icons. Unknown names never reach here. */
const ICONS: Record<string, LucideIcon> = {
  sun: Sun, leaf: Leaf, droplet: Droplet, cloud: Cloud, flame: Flame, zap: Zap, atom: Atom, flask: FlaskConical, dna: Dna,
  heart: Heart, brain: Brain, eye: Eye, globe: Globe, mountain: Mountain, wind: Wind, sprout: Sprout, tree: TreePine, bug: Bug,
  fish: Fish, bird: Bird, moon: Moon, star: Star, magnet: Magnet, battery: BatteryCharging, lightbulb: Lightbulb, gear: Cog,
  scale: Scale, ruler: Ruler, calculator: Calculator, book: BookOpen, landmark: Landmark, crown: Crown, users: Users,
  factory: Factory, coins: Coins, map: Map, clock: Clock, rocket: Rocket, microscope: Microscope, thermometer: Thermometer,
  waves: Waves, bone: Bone, apple: Apple, shield: Shield, target: Target, sparkles: Sparkles,
};

export function SceneIcon({ name, className }: { name: string; className?: string }) {
  const Icon = ICONS[name] ?? Sparkles;
  return <Icon className={className} aria-hidden />;
}
