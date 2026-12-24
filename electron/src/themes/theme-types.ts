export type MoodmTheme = 'default' | 'pixel';

export type PixelPalette = 'midnight' | 'warm-crt' | 'moss' | 'mono';

export type PixelPlayerStyle = 'cassette' | 'vinyl' | 'console';

export type PixelSceneId =
  | 'midnight-room'
  | 'city-after-dark'
  | 'record-archive'
  | 'quiet-forest';

export interface AppearanceSettings {
  theme: MoodmTheme;
  pixelPalette: PixelPalette;
  pixelPlayerStyle: PixelPlayerStyle;
  pixelScene: PixelSceneId;
  animatedBackground: boolean;
  pixelFont: boolean;
  pixelateCovers: boolean;
  progressiveLyrics: boolean;
  reduceMotion: boolean;
}

export interface PixelPaletteTokens {
  id: PixelPalette;
  name: string;
  subtitle: string;
  bg: string;
  surface: string;
  surfaceRaised: string;
  border: string;
  textMuted: string;
  text: string;
  accent: string;
  accentInk: string;
  swatch: readonly [string, string, string, string, string];
}

export const PIXEL_PALETTES: Record<PixelPalette, PixelPaletteTokens> = {
  midnight: {
    id: 'midnight',
    name: 'Midnight',
    subtitle: 'Oscuro, nocturno y elegante.',
    bg: '#111217',
    surface: '#22242C',
    surfaceRaised: '#2A2C36',
    border: '#3B3C48',
    textMuted: '#A7A0A0',
    text: '#F0E5D5',
    accent: '#C9B39B',
    accentInk: '#111217',
    swatch: ['#111217', '#22242C', '#3B3C48', '#A7A0A0', '#F0E5D5'],
  },
  'warm-crt': {
    id: 'warm-crt',
    name: 'Warm CRT',
    subtitle: 'Fósforo cálido, madera y carbón retro.',
    bg: '#161210',
    surface: '#241D18',
    surfaceRaised: '#2F261F',
    border: '#4D3D30',
    textMuted: '#AD9987',
    text: '#F2E3CE',
    accent: '#D29B63',
    accentInk: '#161210',
    swatch: ['#161210', '#241D18', '#4D3D30', '#AD9987', '#F2E3CE'],
  },
  moss: {
    id: 'moss',
    name: 'Moss',
    subtitle: 'Verde salvia apagado y piedra serena.',
    bg: '#101513',
    surface: '#1B231F',
    surfaceRaised: '#232E29',
    border: '#394A41',
    textMuted: '#99A89F',
    text: '#E4ECE5',
    accent: '#8FAE93',
    accentInk: '#101513',
    swatch: ['#101513', '#1B231F', '#394A41', '#99A89F', '#E4ECE5'],
  },
  mono: {
    id: 'mono',
    name: 'Mono',
    subtitle: 'Grafito monocromo y papel marfil.',
    bg: '#121212',
    surface: '#1E1E1E',
    surfaceRaised: '#272727',
    border: '#424242',
    textMuted: '#9A9A9A',
    text: '#ECECEC',
    accent: '#D4D4D4',
    accentInk: '#121212',
    swatch: ['#121212', '#1E1E1E', '#424242', '#9A9A9A', '#ECECEC'],
  },
};

export const PIXEL_SCENES: ReadonlyArray<{
  id: PixelSceneId;
  name: string;
  description: string;
}> = [
  {
    id: 'midnight-room',
    name: 'Midnight Room',
    description: 'Habitación nocturna con ventana, estantería y tocadiscos.',
  },
  {
    id: 'city-after-dark',
    name: 'City After Dark',
    description: 'Edificios retro iluminados bajo cielo estrellado.',
  },
  {
    id: 'record-archive',
    name: 'Record Archive',
    description: 'Archivo nocturno de discos, casetes y luz de lámpara.',
  },
  {
    id: 'quiet-forest',
    name: 'Quiet Forest',
    description: 'Pinos en silueta, luna alta y calma entre bloques.',
  },
];

export const PIXEL_PLAYER_STYLES: ReadonlyArray<{
  id: PixelPlayerStyle;
  name: string;
  description: string;
}> = [
  {
    id: 'cassette',
    name: 'Casete retro',
    description: 'Ventana de cinta con carretes animados paso a paso.',
  },
  {
    id: 'vinyl',
    name: 'Vinilo pixelado',
    description: 'Disco giratorio de 16 bits con etiqueta y aguja.',
  },
  {
    id: 'console',
    name: 'Consola clásica',
    description: 'Pantalla LCD retro con espectrómetro de bloques.',
  },
];

export const defaultAppearance: AppearanceSettings = {
  theme: 'default',
  pixelPalette: 'midnight',
  pixelPlayerStyle: 'cassette',
  pixelScene: 'midnight-room',
  animatedBackground: true,
  pixelFont: true,
  pixelateCovers: true,
  progressiveLyrics: true,
  reduceMotion: false,
};
