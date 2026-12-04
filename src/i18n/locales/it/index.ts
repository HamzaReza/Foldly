/**
 * Italian strings, split by feature like the English ones (README "i18n convention"). Each
 * `<feature>.json` holds the keys under the `<feature>.` namespace; `buildLocale` merges them into
 * the core `../it.json` and refuses any key defined twice.
 */
import account from './account.json';
import album from './album.json';
import daily from './daily.json';
import home from './home.json';
import levels from './levels.json';
import settings from './settings.json';
import themes from './themes.json';

export const IT_FEATURES = { account, album, daily, home, levels, settings, themes } as const;
