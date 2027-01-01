import { FOLLOW_SYSTEM, ThemePreset } from '../context/ThemeContext';
import { TEMPLATE_CSS } from './themes/template';
import { DEFAULT_THEME } from './themes/default';
import { LIGHT_THEME } from './themes/light';
import { SKETCH_THEME } from './themes/sketch';
import { RETRO_THEME } from './themes/retro';

export { TEMPLATE_CSS };

export const SYSTEM_PRESETS: ThemePreset[] = [
  DEFAULT_THEME,
  LIGHT_THEME,
  { id: FOLLOW_SYSTEM, name: 'Same as the system', css: '', isSystem: true },
  SKETCH_THEME,
  RETRO_THEME
];
