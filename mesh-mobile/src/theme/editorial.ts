import { Platform } from 'react-native';

export const EDITORIAL = {
  paper: '#EFECE6',
  paperCard: '#F7F4EF',
  paperSoft: '#E5E0D7',
  paperElevated: '#FBF9F6',
  ink: '#141414',
  ink2: '#262523',
  inkMuted: '#635F57',
  inkSubtle: '#8B867D',
  border: '#DBD5CA',
  borderStrong: '#C5BEB1',
  obsidian: '#121212',
  obsidian2: '#1C1C1C',
  obsidianBorder: '#2C2C2C',
  ok: '#1E5638',
  okBg: '#E4EFE8',
  warn: '#8A5600',
  warnBg: '#F5EBD7',
  danger: '#9F2A2A',
  dangerBg: '#F6E7E7',
  serif: Platform.select({
    ios: 'Georgia',
    android: 'serif',
    default: 'Georgia',
  }) as string,
  mono: Platform.select({
    ios: 'Menlo',
    android: 'monospace',
    default: 'monospace',
  }) as string,
};
