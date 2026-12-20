import type { GameId } from '../types/room';

export interface GameCatalogItem {
  id: GameId;
  name: string;
  subtitle: string;
  description: string;
  playersLabel: string;
  durationLabel: string;
  accentFrom: string;
  accentTo: string;
  badgeText: string;
  highlights: string[];
}

export const GAME_CATALOG: GameCatalogItem[] = [
  {
    id: 'colors',
    name: 'Colors',
    subtitle: 'Pistas y 480 colores',
    description:
      'Da pistas de 1 o 2 palabras sin mencionar colores básicos y acierta la crayola exacta en un tablero de 480 tonos.',
    playersLabel: '2–10 jugadores (o bots)',
    durationLabel: '5–15 min',
    accentFrom: '#d95d39',
    accentTo: '#c98a1c',
    badgeText: 'Colores · Pistas',
    highlights: [
      'Tablero de 480 crayolas con zoom y bandeja clara/oscura',
      'Modo por turnos clásico o simultáneo rápido',
      'Bots opcionales si faltan jugadores',
    ],
  },
  {
    id: 'batalla-de-palabras',
    name: 'Batalla de Palabras',
    subtitle: '4 tableros · 5 letras',
    description:
      'Compite por turnos en 4 tableros Wordle simultáneos en español. Gana puntos al descubrir letras verdes, amarillas y resolver palabras.',
    playersLabel: '1–8 jugadores',
    durationLabel: '5–10 min',
    accentFrom: '#10b981',
    accentTo: '#0ea5e9',
    badgeText: 'Palabras · Duelo',
    highlights: [
      'Los 4 tableros visibles a la vez en móvil (2×2)',
      'Puntuación por descubrimiento (+15 / +10 / +5 / +20)',
      'Reloj de turno sincronizado con el servidor',
    ],
  },
  {
    id: 'wordaround',
    name: 'WordARound',
    subtitle: 'Anillos giratorios',
    description:
      'Encuentra la palabra escondida en el anillo activo girando la tarjeta y tocando las 2 primeras letras en sentido horario antes que nadie.',
    playersLabel: '1–12 jugadores',
    durationLabel: '3–8 min',
    accentFrom: '#c8432b',
    accentTo: '#176b78',
    badgeText: 'Rapidez · Anillos',
    highlights: [
      '5,000 palabras en español en 3 anillos de dificultad',
      'Giro táctil + solución en 2 toques (ideal en llamadas)',
      'Bonificación por rapidez de hasta +50 pts',
    ],
  },
];

export function getGameMeta(id: GameId): GameCatalogItem {
  return GAME_CATALOG.find((g) => g.id === id) ?? GAME_CATALOG[0];
}
