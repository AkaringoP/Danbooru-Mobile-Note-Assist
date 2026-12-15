import {CHROME_STYLES} from './styles/chrome';
import {BOX_STYLES} from './styles/boxes';
import {POPOVER_STYLES} from './styles/popover';
import {EMBED_TAB_STYLES} from './styles/embed-tabs';
import {EMBED_BOX_ROW_STYLES} from './styles/embed-box-rows';
import {EMBED_TEXT_ROW_STYLES} from './styles/embed-text-rows';
import {EMBED_PRESET_ORDER_STYLES} from './styles/embed-presets-order';
import {POPOVER_BODY_STYLES} from './styles/popover-body';
import {CONFIRM_STYLES} from './styles/confirm';
import {TOAST_STYLES} from './styles/toast';
import {STYLE_POPOVER_STYLES} from './styles/style-popover';
import {PICKER_STYLES} from './styles/pickers';

/**
 * Every rule the script injects, as one string (`main.ts` puts it in a
 * `<style>`). The parts are in the order the rules had when they were
 * one file: later rules win ties, so keep the order.
 */
export const STYLES = [
  CHROME_STYLES,
  BOX_STYLES,
  POPOVER_STYLES,
  EMBED_TAB_STYLES,
  EMBED_BOX_ROW_STYLES,
  EMBED_TEXT_ROW_STYLES,
  EMBED_PRESET_ORDER_STYLES,
  POPOVER_BODY_STYLES,
  CONFIRM_STYLES,
  TOAST_STYLES,
  STYLE_POPOVER_STYLES,
  PICKER_STYLES,
].join('');
