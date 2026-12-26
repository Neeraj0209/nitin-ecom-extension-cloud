import { detectPlatformFromUrl, isSupportedCatalogRoute, isSupportedHost } from './shared/routes.js';
import { getPersistedSettings, getPlatformStorageKeys, saveProfiles } from './shared/storage.js';
import { PLATFORMS, STORAGE_KEYS } from './shared/contracts.js';
import { isLicenseValidInBackground } from './shared/license.js';

const HAS_SIDE_PANEL = Boolean(chrome.sidePanel && typeof chrome.sidePanel.setPanelBehavior === 'function');
const HAS_SIDE_PANEL_OPTIONS = Boolean(chrome.sidePanel && typeof chrome.sidePanel.setOptions === 'function');
const HAS_SIDE_PANEL_OPEN = Boolean(chrome.sidePanel && typeof chrome.sidePanel.open === 'function');

let panelWindowId = null;

async function injectRegisteredContentScript(tabId) {
  const [contentScript] = chrome.runtime.getManifest().content_scripts ?? [];
  if (!contentScript?.js?.length) {
    return false;
  }

  if (contentScript.css?.length) {
    await chrome.scripting
      .insertCSS({
        target: { tabId },
        files: contentScript.css,
      })
      .catch(() => undefined);
  }

  await chrome.scripting.executeScript({
    target: { tabId },
    files: contentScript.js,
  });

  return true;
}

async function setSidePanelForTab(tabId, url) {
  if (!HAS_SIDE_PANEL_OPTIONS) {
    return;
  }
  await chrome.sidePanel
    .setOptions({
      tabId,
      enabled: isSupportedHost(url),
      path: 'sidepanel.html',
    })
    .catch(() => undefined);
}

async function enableSidePanelBehavior() {
  if (!HAS_SIDE_PANEL) {
    return;
  }
  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => undefined);
}

async function rememberSourceTab(tab) {
  if (!tab?.id || !tab.url) {
    return;
  }
  if (tab.url.startsWith('chrome-extension://') || tab.url.startsWith('chrome://') || tab.url.startsWith('devtools://')) {
    return;
  }
  await chrome.storage.local.set({ [STORAGE_KEYS.lastSourceTabId]: tab.id }).catch(() => undefined);
}

async function openFallbackWindow(sourceTab) {
  if (sourceTab) {
    await rememberSourceTab(sourceTab);
  }

  if (panelWindowId !== null) {
    try {
      await chrome.windows.update(panelWindowId, { focused: true });
      return;
    } catch {
      panelWindowId = null;
    }
  }

  const winWidth = 410;
  const winHeight = 720;
  let createOpts = {
    url: chrome.runtime.getURL('sidepanel.html?mode=window'),
    type: 'popup',
    width: winWidth,
    height: winHeight,
  };

  try {
    const currentWin = await chrome.windows.getLastFocused({ windowTypes: ['normal'] });
    if (currentWin && typeof currentWin.left === 'number' && typeof currentWin.width === 'number') {
      const left = Math.max(0, currentWin.left + currentWin.width - winWidth - 16);
      const top = Math.max(0, (currentWin.top ?? 40) + 40);
      createOpts = { ...createOpts, left, top };
    }
  } catch {
    // Ignore window positioning errors on restricted environments
  }

  const created = await chrome.windows.create(createOpts);
  panelWindowId = created?.id ?? null;
}

async function configureOpenTabs() {
  const tabs = await chrome.tabs.query({});
  await Promise.all(
    tabs
      .filter((tab) => tab.id !== undefined && Boolean(tab.url))
      .map((tab) => setSidePanelForTab(tab.id, tab.url)),
  );
}

async function upsertCapturedField(profileId, field, platform = PLATFORMS.meesho) {
  const { profilesKey } = getPlatformStorageKeys(platform);
  const result = await chrome.storage.local.get({ [profilesKey]: {} });
  const profiles = result[profilesKey];
  const profile = profiles[profileId];
  if (!profile) {
    return false;
  }

  const existingIndex = profile.fields.findIndex((entry) => entry.selector === field.selector);
  const nextFields = [...profile.fields];
  if (existingIndex >= 0) {
    nextFields[existingIndex] = field;
  } else {
    nextFields.push(field);
  }

  profiles[profileId] = {
    ...profile,
    fields: nextFields,
    updatedAt: Date.now(),
  };
  await saveProfiles(profiles, platform);
  return true;
}

chrome.runtime.onInstalled.addListener(async () => {
  await enableSidePanelBehavior();
  await configureOpenTabs();
});

chrome.runtime.onStartup.addListener(async () => {
  await enableSidePanelBehavior();
  await configureOpenTabs();
});

// Windows 7 / Chrome 109 fallback: chrome.sidePanel does not exist before Chrome 114
if (chrome.action?.onClicked) {
  chrome.action.onClicked.addListener(async (tab) => {
    if (HAS_SIDE_PANEL) {
      return;
    }
    await openFallbackWindow(tab);
  });
}

if (chrome.windows?.onRemoved) {
  chrome.windows.onRemoved.addListener((windowId) => {
    if (windowId === panelWindowId) {
      panelWindowId = null;
    }
  });
}

if (chrome.windows?.onFocusChanged) {
  chrome.windows.onFocusChanged.addListener(async (windowId) => {
    if (windowId === chrome.windows.WINDOW_ID_NONE || windowId === panelWindowId) {
      return;
    }
    try {
      const win = await chrome.windows.get(windowId);
      if (win?.type === 'normal') {
        const [activeTab] = await chrome.tabs.query({ active: true, windowId });
        if (activeTab) {
          await rememberSourceTab(activeTab);
        }
      }
    } catch {
      // Ignore closed/transient windows
    }
  });
}

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if ((changeInfo.status !== 'complete' && !changeInfo.url) || !tab.url) {
    return;
  }

  await setSidePanelForTab(tabId, tab.url);
  if (tab.active) {
    await rememberSourceTab(tab);
  }

  if (HAS_SIDE_PANEL_OPEN && isSupportedCatalogRoute(tab.url)) {
    const valid = await isLicenseValidInBackground();
    if (valid) {
      await chrome.sidePanel.open({ tabId }).catch(() => undefined);
    }
  }
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (tab?.url) {
    await setSidePanelForTab(tabId, tab.url);
    await rememberSourceTab(tab);
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  const valid = await isLicenseValidInBackground();
  if (!valid) {
    return;
  }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url || !isSupportedHost(tab.url)) {
    return;
  }

  const settings = await getPersistedSettings();
  if (command === 'open-profit-calculator') {
    await chrome.tabs.sendMessage(tab.id, { action: 'OPEN_PROFIT_CALCULATOR' }).catch(() => undefined);
  }

  if (command === 'toggle-dark-mode') {
    const nextValue = !settings.themeMode;
    await chrome.storage.local.set({ [STORAGE_KEYS.themeMode]: nextValue });
    await chrome.tabs.sendMessage(tab.id, { action: 'TOGGLE_DARK_MODE', enabled: nextValue }).catch(() => undefined);
  }

  if (command === 'open-shortcut-help') {
    await chrome.tabs.sendMessage(tab.id, { action: 'OPEN_SHORTCUT_HELP' }).catch(() => undefined);
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  void (async () => {
    switch (message.type) {
      case 'VERIFY_LICENSE': {
        sendResponse({ valid: await isLicenseValidInBackground() });
        return;
      }
      case 'ENSURE_CONTENT_SCRIPT': {
        if (!(await isLicenseValidInBackground())) {
          sendResponse({ success: false, message: 'Extension is not activated on this PC.' });
          return;
        }
        sendResponse({ success: await injectRegisteredContentScript(message.tabId) });
        return;
      }
      case 'UPSERT_CAPTURED_FIELD': {
        if (!(await isLicenseValidInBackground())) {
          sendResponse({ success: false, message: 'Extension is not activated on this PC.' });
          return;
        }
        const platform = message.platform ?? detectPlatformFromUrl(sender?.tab?.url ?? '') ?? PLATFORMS.meesho;
        sendResponse({ success: await upsertCapturedField(message.profileId, message.field, platform) });
        return;
      }
      case 'VERIFY_ROUTE': {
        sendResponse({
          success: true,
          supported: Boolean(message.url && isSupportedCatalogRoute(message.url)),
        });
        return;
      }
      default: {
        sendResponse({ success: false, message: 'Unknown action.' });
      }
    }
  })().catch((error) => {
    sendResponse({
      success: false,
      message: error instanceof Error ? error.message : 'Unexpected background error.',
    });
  });

  return true;
});
