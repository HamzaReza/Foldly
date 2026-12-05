/**
 * Brazilian Portuguese strings, split by feature like the English ones (README "i18n convention"). Each
 * `<feature>.json` holds the keys under the `<feature>.` namespace; `buildLocale` merges them into
 * the core `../pt-BR.json` and refuses any key defined twice.
 */
import account from './account.json';
import ads from './ads.json';
import album from './album.json';
import daily from './daily.json';
import home from './home.json';
import levels from './levels.json';
import notifications from './notifications.json';
import settings from './settings.json';
import shop from './shop.json';
import themes from './themes.json';

export const PT_BR_FEATURES = {
  account,
  ads,
  album,
  daily,
  home,
  levels,
  notifications,
  settings,
  shop,
  themes,
} as const;
