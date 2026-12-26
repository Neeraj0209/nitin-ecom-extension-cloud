import { PLATFORMS, STORAGE_KEYS } from './contracts.js';

export function getPlatformStorageKeys(platform = PLATFORMS.meesho) {
  if (platform === PLATFORMS.flipkart) {
    return {
      profilesKey: STORAGE_KEYS.flipkartProfiles,
      defaultsKey: STORAGE_KEYS.flipkartDefaults,
      lastSelectedProfileIdKey: STORAGE_KEYS.flipkartLastSelectedProfileId,
    };
  }

  return {
    profilesKey: STORAGE_KEYS.profiles,
    defaultsKey: STORAGE_KEYS.defaults,
    lastSelectedProfileIdKey: STORAGE_KEYS.lastSelectedProfileId,
  };
}

export async function getPersistedSettings() {
  const result = await chrome.storage.local.get({
    [STORAGE_KEYS.profiles]: {},
    [STORAGE_KEYS.defaults]: {},
    [STORAGE_KEYS.lastSelectedProfileId]: null,
    [STORAGE_KEYS.flipkartProfiles]: {},
    [STORAGE_KEYS.flipkartDefaults]: {},
    [STORAGE_KEYS.flipkartLastSelectedProfileId]: null,
    [STORAGE_KEYS.selectedPlatform]: PLATFORMS.meesho,
    [STORAGE_KEYS.lastTab]: 'profiles',
    [STORAGE_KEYS.themeMode]: false,
    [STORAGE_KEYS.statsBarEnabled]: true,
    [STORAGE_KEYS.orderAccepterEnabled]: false,
  });

  return {
    profiles: result[STORAGE_KEYS.profiles],
    defaults: result[STORAGE_KEYS.defaults],
    lastSelectedProfileId: result[STORAGE_KEYS.lastSelectedProfileId],
    flipkartProfiles: result[STORAGE_KEYS.flipkartProfiles],
    flipkartDefaults: result[STORAGE_KEYS.flipkartDefaults],
    flipkartLastSelectedProfileId: result[STORAGE_KEYS.flipkartLastSelectedProfileId],
    selectedPlatform: result[STORAGE_KEYS.selectedPlatform] === PLATFORMS.flipkart ? PLATFORMS.flipkart : PLATFORMS.meesho,
    lastTab: result[STORAGE_KEYS.lastTab],
    themeMode: Boolean(result[STORAGE_KEYS.themeMode]),
    statsBarEnabled: Boolean(result[STORAGE_KEYS.statsBarEnabled]),
    orderAccepterEnabled: Boolean(result[STORAGE_KEYS.orderAccepterEnabled]),
  };
}

export async function saveProfiles(profiles, platform = PLATFORMS.meesho) {
  const { profilesKey } = getPlatformStorageKeys(platform);
  await chrome.storage.local.set({ [profilesKey]: profiles });
}

export async function saveDefaults(defaults, platform = PLATFORMS.meesho) {
  const { defaultsKey } = getPlatformStorageKeys(platform);
  await chrome.storage.local.set({ [defaultsKey]: defaults });
}

export async function saveSidePanelState(input) {
  await chrome.storage.local.set({
    ...(input.lastSelectedProfileId !== undefined ? { [STORAGE_KEYS.lastSelectedProfileId]: input.lastSelectedProfileId } : {}),
    ...(input.flipkartLastSelectedProfileId !== undefined
      ? { [STORAGE_KEYS.flipkartLastSelectedProfileId]: input.flipkartLastSelectedProfileId }
      : {}),
    ...(input.selectedPlatform ? { [STORAGE_KEYS.selectedPlatform]: input.selectedPlatform } : {}),
    ...(input.lastTab ? { [STORAGE_KEYS.lastTab]: input.lastTab } : {}),
    ...(input.themeMode !== undefined ? { [STORAGE_KEYS.themeMode]: input.themeMode } : {}),
    ...(input.statsBarEnabled !== undefined ? { [STORAGE_KEYS.statsBarEnabled]: input.statsBarEnabled } : {}),
    ...(input.orderAccepterEnabled !== undefined ? { [STORAGE_KEYS.orderAccepterEnabled]: input.orderAccepterEnabled } : {}),
  });
}
