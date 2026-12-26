import {
  DEFAULT_FIELD_GROUPS,
  FLIPKART_DEFAULT_FIELD_GROUPS,
  PLATFORMS,
  PRIVACY_POLICY_URL,
  REFUND_POLICY_URL,
  STORAGE_KEYS,
  SUPPORT_PAGE_URL,
  TERMS_OF_SERVICE_URL,
} from './shared/contracts.js';
import { EXTENSION_NAME, EXTENSION_SUBTITLE } from './shared/product.js';
import { detectPlatformFromUrl, isSupportedCatalogRoute, isSupportedHost } from './shared/routes.js';
import { getPersistedSettings, saveDefaults, saveProfiles, saveSidePanelState } from './shared/storage.js';
import { mergeDefaultsIntoProfile } from './shared/defaults.js';
import { activateWithOtp, getLicenseStatus } from './shared/license.js';

const root = document.getElementById('root');
const IS_WINDOW_MODE = new URLSearchParams(window.location.search).get('mode') === 'window';

const CONTACT_PHONE = '9171350369';
const WHATSAPP_NUMBER = '919171350369';
const UPI_ID = '7415851964-5@ybl';
const UPI_QR_PATH = 'assets/upi-qr.jpg';

function openWhatsAppSupport(deviceCode = '') {
  const text = deviceCode
    ? `Hi, I need an activation OTP for @nitin_ecom extension.\nDevice Code: ${deviceCode}`
    : 'Hi, I need support for @nitin_ecom extension.';
  openExternalUrl(`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`);
}

const defaultSettings = {
  profiles: {},
  defaults: {},
  lastSelectedProfileId: null,
  flipkartProfiles: {},
  flipkartDefaults: {},
  flipkartLastSelectedProfileId: null,
  selectedPlatform: PLATFORMS.meesho,
  lastTab: 'profiles',
  themeMode: false,
  statsBarEnabled: true,
  orderAccepterEnabled: false,
};

const state = {
  view: {
    loading: true,
    activated: false,
    deviceCode: '',
    licenseReason: 'not_activated',
    plan: 'Lifetime',
    expiresAt: null,
    activatedAt: null,
  },
  settings: { ...defaultSettings },
  otpDraft: '',
  activationError: '',
  activating: false,
  renameDraft: '',
  renameMode: null, // 'create' | 'rename' | null
  deleteConfirming: false,
  captureRunning: false,
  autofillRunning: false,
  lastAutofillReport: null,
  showCapturedFields: false,
};

// ---------------- helpers ----------------

function h(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'class') {
      node.className = value;
    } else if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'html') {
      node.innerHTML = value;
    } else if (value !== undefined && value !== null && value !== false) {
      node.setAttribute(key, value === true ? '' : value);
    }
  }
  for (const child of [].concat(children)) {
    if (child === null || child === undefined || child === false) continue;
    node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

let toastTimer = null;
function showToast(message, tone) {
  let node = document.getElementById('nitin-ecom-panel-toast');
  if (!node) {
    node = document.createElement('div');
    node.id = 'nitin-ecom-panel-toast';
    document.body.appendChild(node);
  }
  node.className = `toast toast-${tone}`;
  node.textContent = message;
  node.style.display = 'block';
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    node.style.display = 'none';
  }, 2800);
}

function openExternalUrl(url) {
  chrome.tabs.create({ url });
}

function coerceImportedProfiles(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Expected a JSON object keyed by profile id.');
  }

  const nextProfiles = {};

  for (const [profileId, rawProfile] of Object.entries(input)) {
    if (!rawProfile || typeof rawProfile !== 'object') continue;

    const rawName = typeof rawProfile.name === 'string' ? rawProfile.name.trim() : '';
    const rawFields = Array.isArray(rawProfile.fields) ? rawProfile.fields : [];
    const sanitizedFields = rawFields
      .filter((field) => field && typeof field === 'object' && typeof field.selector === 'string' && typeof field.value === 'string')
      .map((field) => ({
        selector: field.selector.trim(),
        value: field.value,
        ...(typeof field.type === 'string' ? { type: field.type } : {}),
      }))
      .filter((field) => field.selector);

    if (!rawName) continue;

    const sanitizedId = typeof rawProfile.id === 'string' && rawProfile.id.trim() ? rawProfile.id.trim() : profileId;
    nextProfiles[sanitizedId] = {
      id: sanitizedId,
      name: rawName,
      fields: sanitizedFields,
      updatedAt: typeof rawProfile.updatedAt === 'number' ? rawProfile.updatedAt : Date.now(),
    };
  }

  if (Object.keys(nextProfiles).length === 0) {
    throw new Error('No valid profiles were found in the selected file.');
  }

  return nextProfiles;
}

async function copyText(text, successMessage = 'Copied to clipboard.') {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      showToast(successMessage, 'success');
      return;
    }
  } catch {
    // Fallback for Windows 7 / restricted focus
  }

  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-9999px';
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    document.body.removeChild(area);
    showToast(successMessage, 'success');
  } catch {
    showToast('Select the code and press Ctrl+C to copy.', 'info');
  }
}

function licenseErrorMessage(reason, serverMessage = '') {
  if (serverMessage) return serverMessage;
  switch (reason) {
    case 'device_mismatch':
      return 'This extension was moved or copied from another PC. Enter a new OTP for this Device Code.';
    case 'revoked':
      return 'This license has been blocked by the admin.';
    case 'expired':
      return 'Your license has expired. Please request a renewal OTP.';
    case 'reset':
      return 'Your license was reset by the admin. Please enter a fresh OTP.';
    case 'network_error':
      return 'Internet connection required to verify your license.';
    case 'invalid_record':
      return 'Saved license data is invalid. Please re-enter your OTP.';
    default:
      return '';
  }
}

async function ensureLicenseActive() {
  const status = await getLicenseStatus();
  if (status.valid) {
    state.view.activated = true;
    state.view.deviceCode = status.deviceCode;
    state.view.plan = status.plan || state.view.plan || 'Lifetime';
    state.view.expiresAt = status.expiresAt ?? null;
    state.view.activatedAt = status.activatedAt ?? null;
    state.view.licenseReason = status.reason;
    return true;
  }

  state.view = {
    loading: false,
    activated: false,
    deviceCode: status.deviceCode,
    licenseReason: status.reason,
    plan: 'Lifetime',
    expiresAt: null,
    activatedAt: null,
  };
  state.activationError = licenseErrorMessage(status.reason, status.message);
  render();
  showToast('Please activate this PC with a valid OTP.', 'error');
  return false;
}

async function handleActivate(event) {
  if (event && typeof event.preventDefault === 'function') {
    event.preventDefault();
  }
  if (state.activating) return;

  const rawOtp = state.otpDraft.trim();
  if (!rawOtp) {
    state.activationError = 'Please enter the OTP you received.';
    render();
    return;
  }

  state.activating = true;
  state.activationError = '';
  render();

  try {
    const result = await activateWithOtp(rawOtp);
    if (!result.success) {
      state.activating = false;
      state.activationError = result.message || 'Invalid OTP for this PC.';
      render();
      return;
    }

    const [persisted, activeTab] = await Promise.all([getPersistedSettings(), getActiveTab()]);
    const detectedPlatform = activeTab?.url ? detectPlatformFromUrl(activeTab.url) : null;
    const selectedPlatform = detectedPlatform || persisted.selectedPlatform || PLATFORMS.meesho;

    state.activating = false;
    state.otpDraft = '';
    state.activationError = '';
    state.view = {
      loading: false,
      activated: true,
      deviceCode: result.deviceCode,
      licenseReason: 'active',
      plan: result.plan || 'Lifetime',
      expiresAt: result.expiresAt ?? null,
      activatedAt: Date.now(),
    };
    state.settings = {
      ...persisted,
      selectedPlatform,
    };
    render();
    showToast(`Activated (${state.view.plan}) on this PC!`, 'success');
  } catch (error) {
    state.activating = false;
    state.activationError = error instanceof Error ? error.message : 'Activation failed.';
    render();
  }
}

async function sendBackgroundMessage(message) {
  return chrome.runtime.sendMessage(message);
}

async function getActiveTab() {
  if (!IS_WINDOW_MODE) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.url && !tab.url.startsWith('chrome-extension://')) {
      return tab;
    }
  }

  try {
    const stored = await chrome.storage.local.get({ [STORAGE_KEYS.lastSourceTabId]: null });
    const trackedId = stored[STORAGE_KEYS.lastSourceTabId];
    if (typeof trackedId === 'number') {
      const trackedTab = await chrome.tabs.get(trackedId).catch(() => null);
      if (trackedTab?.id && trackedTab.url && !trackedTab.url.startsWith('chrome-extension://')) {
        return trackedTab;
      }
    }
  } catch {
    // Ignore storage read errors and fall back to querying normal windows
  }

  const normalTabs = await chrome.tabs.query({ active: true, windowType: 'normal' }).catch(() => []);
  const supported = normalTabs.find((tab) => tab.url && isSupportedHost(tab.url));
  return supported || normalTabs[0] || null;
}

async function ensureContentReady(tabId) {
  const pingContent = async () => {
    try {
      const response = await chrome.tabs.sendMessage(tabId, { action: 'PING_CONTENT' });
      return Boolean(response?.ready);
    } catch {
      return false;
    }
  };

  if (await pingContent()) return true;

  try {
    const injection = await sendBackgroundMessage({ type: 'ENSURE_CONTENT_SCRIPT', tabId });
    if (!injection.success) return false;
  } catch {
    return false;
  }

  return pingContent();
}

async function sendContentMessage(tabId, message) {
  return chrome.tabs.sendMessage(tabId, message);
}

function formatFieldCount(profile) {
  if (!profile) return 'No profile selected';
  return profile.fields.length > 0 ? `${profile.fields.length} fields ready` : 'No fields captured yet';
}

function getActivePlatform() {
  return state.settings.selectedPlatform === PLATFORMS.flipkart ? PLATFORMS.flipkart : PLATFORMS.meesho;
}

function getPlatformLabel(platform = getActivePlatform()) {
  return platform === PLATFORMS.flipkart ? 'Flipkart Seller' : 'Meesho Supplier';
}

function getProfilesForPlatform(platform = getActivePlatform()) {
  return platform === PLATFORMS.flipkart ? state.settings.flipkartProfiles : state.settings.profiles;
}

function setProfilesForPlatform(profiles, platform = getActivePlatform()) {
  if (platform === PLATFORMS.flipkart) {
    state.settings.flipkartProfiles = profiles;
  } else {
    state.settings.profiles = profiles;
  }
}

function getDefaultsForPlatform(platform = getActivePlatform()) {
  return platform === PLATFORMS.flipkart ? state.settings.flipkartDefaults : state.settings.defaults;
}

function setDefaultsForPlatform(defaults, platform = getActivePlatform()) {
  if (platform === PLATFORMS.flipkart) {
    state.settings.flipkartDefaults = defaults;
  } else {
    state.settings.defaults = defaults;
  }
}

function getSelectedProfileIdForPlatform(platform = getActivePlatform()) {
  return platform === PLATFORMS.flipkart ? state.settings.flipkartLastSelectedProfileId : state.settings.lastSelectedProfileId;
}

function setSelectedProfileIdForPlatform(profileId, platform = getActivePlatform()) {
  if (platform === PLATFORMS.flipkart) {
    state.settings.flipkartLastSelectedProfileId = profileId;
  } else {
    state.settings.lastSelectedProfileId = profileId;
  }
}

async function persistSettings(next) {
  Object.assign(state.settings, next);
  await saveSidePanelState({
    lastSelectedProfileId: state.settings.lastSelectedProfileId,
    flipkartLastSelectedProfileId: state.settings.flipkartLastSelectedProfileId,
    selectedPlatform: getActivePlatform(),
    lastTab: state.settings.lastTab,
    themeMode: state.settings.themeMode,
    statsBarEnabled: state.settings.statsBarEnabled,
    orderAccepterEnabled: state.settings.orderAccepterEnabled,
  });
}

function getSelectedProfile(platform = getActivePlatform()) {
  const id = getSelectedProfileIdForPlatform(platform);
  const profiles = getProfilesForPlatform(platform);
  return id ? profiles[id] : undefined;
}

async function switchPlatform(platform) {
  const nextPlatform = platform === PLATFORMS.flipkart ? PLATFORMS.flipkart : PLATFORMS.meesho;
  if (nextPlatform === getActivePlatform()) return;
  state.renameMode = null;
  state.renameDraft = '';
  state.deleteConfirming = false;
  state.captureRunning = false;
  state.autofillRunning = false;
  state.lastAutofillReport = null;
  await persistSettings({ selectedPlatform: nextPlatform });
  render();
}

// ---------------- action handlers ----------------

async function upsertProfiles(profiles, nextSelectedProfileId, platform = getActivePlatform()) {
  await saveProfiles(profiles, platform);
  setProfilesForPlatform(profiles, platform);
  setSelectedProfileIdForPlatform(nextSelectedProfileId, platform);
  await persistSettings({});
}

async function handleCreateOrRenameProfile() {
  const draft = state.renameDraft.trim();
  if (!draft) return;

  const platform = getActivePlatform();
  const profiles = getProfilesForPlatform(platform);
  const selectedProfile = getSelectedProfile(platform);

  if (state.renameMode === 'create') {
    const id = `profile_${Date.now()}`;
    const nextProfiles = { ...profiles, [id]: { id, name: draft, fields: [], updatedAt: Date.now() } };
    await upsertProfiles(nextProfiles, id, platform);
    showToast(`Created profile ${draft}.`, 'success');
  }

  if (state.renameMode === 'rename' && selectedProfile) {
    const nextProfiles = {
      ...profiles,
      [selectedProfile.id]: { ...selectedProfile, name: draft, updatedAt: Date.now() },
    };
    await upsertProfiles(nextProfiles, selectedProfile.id, platform);
    showToast('Profile renamed.', 'success');
  }

  state.renameMode = null;
  state.renameDraft = '';
  render();
}

async function handleDeleteProfile() {
  const platform = getActivePlatform();
  const selectedProfile = getSelectedProfile(platform);
  if (!selectedProfile) return;

  const nextProfiles = { ...getProfilesForPlatform(platform) };
  delete nextProfiles[selectedProfile.id];
  const nextSelectedProfileId = Object.keys(nextProfiles)[0] ?? null;
  await upsertProfiles(nextProfiles, nextSelectedProfileId, platform);
  state.deleteConfirming = false;
  showToast('Profile deleted.', 'info');
  render();
}

async function validateActivePlatformTab() {
  const platform = getActivePlatform();
  const tab = await getActiveTab();
  if (!tab?.id || !tab.url || !isSupportedHost(tab.url)) {
    showToast(`Open ${getPlatformLabel(platform)} first.`, 'error');
    return null;
  }

  const tabPlatform = detectPlatformFromUrl(tab.url);
  if (tabPlatform !== platform) {
    showToast(
      `This tab is ${getPlatformLabel(tabPlatform)}. Switch selector to ${tabPlatform === PLATFORMS.flipkart ? 'Flipkart' : 'Meesho'} or open ${getPlatformLabel(platform)}.`,
      'error',
    );
    return null;
  }

  if (!isSupportedCatalogRoute(tab.url, platform)) {
    showToast(
      platform === PLATFORMS.flipkart
        ? 'Go to a Flipkart single listing add or edit page first.'
        : 'Go to a single catalog add or edit page first.',
      'error',
    );
    return null;
  }

  if (!(await ensureContentReady(tab.id))) {
    showToast('Content script is not ready on this tab.', 'error');
    return null;
  }

  return { tab, platform };
}

async function runOnActiveCatalogTab(message, onSuccess) {
  const validated = await validateActivePlatformTab();
  if (!validated) return false;

  const result = await sendContentMessage(validated.tab.id, {
    ...message,
    platform: validated.platform,
  });
  await onSuccess(result, validated.tab, validated.platform);
  return true;
}

async function handleCapture() {
  if (!(await ensureLicenseActive())) return;
  const selectedProfile = getSelectedProfile();
  if (!selectedProfile) {
    showToast('Select a profile first.', 'error');
    return;
  }

  await runOnActiveCatalogTab({ action: 'START_CAPTURE', profileId: selectedProfile.id }, async () => {
    state.captureRunning = true;
    showToast('Capture mode started.', 'info');
    render();
  });
}

async function handleStopCapture() {
  const tab = await getActiveTab();
  if (!tab?.id) return;
  await sendContentMessage(tab.id, { action: 'STOP_CAPTURE' });
  state.captureRunning = false;
  showToast('Capture mode stopped.', 'info');
  render();
}

async function handleAutoCapture() {
  if (!(await ensureLicenseActive())) return;
  const selectedProfile = getSelectedProfile();
  if (!selectedProfile) {
    showToast('Select a profile first.', 'error');
    return;
  }

  await runOnActiveCatalogTab({ action: 'AUTO_CAPTURE', profileId: selectedProfile.id }, async (result) => {
    if (result.success) {
      state.settings = await getPersistedSettings();
      showToast(`Captured ${result.count} fields.`, 'success');
      render();
    } else if (result.error) {
      showToast(result.error, 'error');
    }
  });
}

async function handleAutofill() {
  if (!(await ensureLicenseActive())) return;
  const platform = getActivePlatform();
  const selectedProfile = getSelectedProfile(platform);
  if (!selectedProfile) {
    showToast('Select a profile first.', 'error');
    return;
  }

  const validated = await validateActivePlatformTab();
  if (!validated) return;

  const payload = mergeDefaultsIntoProfile(selectedProfile, getDefaultsForPlatform(platform), platform);
  state.autofillRunning = true;
  state.lastAutofillReport = null;
  render();

  sendContentMessage(validated.tab.id, { action: 'AUTOFILL', data: payload, platform })
    .then((result) => {
      state.autofillRunning = false;
      const problems = [...(result.failedNames ?? []), ...(result.missedNames ?? [])];
      state.lastAutofillReport = {
        filled: result.filled ?? 0,
        skipped: result.skipped ?? 0,
        unchanged: result.unchanged ?? 0,
        problems,
        tabTrace: result.tabTrace ?? [],
      };
      let toastMessage;
      if (result.stopped) {
        toastMessage = 'Autofill stopped.';
      } else if (problems.length > 0) {
        const preview = problems.slice(0, 4).join(', ');
        toastMessage = `Filled ${result.filled}, unchanged ${result.unchanged ?? 0}, missed (${problems.length}): ${preview}`;
      } else {
        toastMessage = `Autofill complete. Filled ${result.filled}, skipped ${result.skipped}.`;
      }
      showToast(toastMessage, result.stopped ? 'info' : problems.length > 0 ? 'info' : 'success');
      render();
    })
    .catch(() => {
      state.autofillRunning = false;
      showToast('Autofill failed on the current page.', 'error');
      render();
    });
}

async function handleStopAutofill() {
  const tab = await getActiveTab();
  if (!tab?.id) return;
  await sendContentMessage(tab.id, { action: 'STOP_AUTOFILL' });
  state.autofillRunning = false;
  showToast('Stop requested. Waiting for the current field cycle to end.', 'info');
  render();
}

function handleDefaultsChange(key, value) {
  const platform = getActivePlatform();
  const current = getDefaultsForPlatform(platform);
  setDefaultsForPlatform({ ...current, [key]: value }, platform);
}

async function handleSaveDefaults() {
  const platform = getActivePlatform();
  await saveDefaults(getDefaultsForPlatform(platform), platform);
  showToast(`${platform === PLATFORMS.flipkart ? 'Flipkart' : 'Meesho'} defaults saved.`, 'success');
}

async function handleToggleTool(tool) {
  if (!(await ensureLicenseActive())) return;
  const nextValue = !state.settings[tool];
  await persistSettings({ [tool]: nextValue });
  render();

  const tab = await getActiveTab();
  if (tab?.id && tab.url && isSupportedHost(tab.url) && (await ensureContentReady(tab.id))) {
    const action = tool === 'themeMode' ? 'TOGGLE_DARK_MODE' : 'TOGGLE_STATS_BAR';
    await sendContentMessage(tab.id, { action, enabled: nextValue });
  }
}

async function handleOpenTool(action) {
  if (!(await ensureLicenseActive())) return;
  const tab = await getActiveTab();
  if (!tab?.id || !tab.url || !isSupportedHost(tab.url) || !(await ensureContentReady(tab.id))) {
    showToast('Open a Meesho Supplier or Flipkart Seller page first.', 'error');
    return;
  }

  await sendContentMessage(tab.id, { action });
  showToast(action === 'OPEN_PROFIT_CALCULATOR' ? 'Calculator opened on page.' : 'Order accepter opened on page.', 'info');
}

async function handleShortcutHelp() {
  if (!(await ensureLicenseActive())) return;
  const tab = await getActiveTab();
  if (!tab?.id || !tab.url || !isSupportedHost(tab.url) || !(await ensureContentReady(tab.id))) {
    showToast('Open a Meesho Supplier or Flipkart Seller page first.', 'error');
    return;
  }

  await sendContentMessage(tab.id, { action: 'OPEN_SHORTCUT_HELP' });
  showToast('Shortcut help opened on page.', 'info');
}

async function handleExportProfiles() {
  if (!(await ensureLicenseActive())) return;
  const platform = getActivePlatform();
  const profiles = getProfilesForPlatform(platform);
  if (Object.keys(profiles).length === 0) {
    showToast('No profiles to export.', 'info');
    return;
  }

  const payload = JSON.stringify(profiles, null, 2);
  const blob = new Blob([payload], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `nitin-ecom-${platform}-profiles-${Date.now()}.json`;
  link.click();
  URL.revokeObjectURL(url);
  showToast('Profiles exported.', 'success');
}

async function handleImportProfiles(event) {
  if (!(await ensureLicenseActive())) {
    event.currentTarget.value = '';
    return;
  }
  const file = event.target.files?.[0];
  if (!file) return;

  try {
    const platform = getActivePlatform();
    const imported = coerceImportedProfiles(JSON.parse(await file.text()));
    const nextProfiles = { ...getProfilesForPlatform(platform) };
    for (const [id, profile] of Object.entries(imported)) {
      const nextId = nextProfiles[id] ? `profile_${Date.now()}_${Math.random().toString(36).slice(2, 5)}` : id;
      nextProfiles[nextId] = { ...profile, id: nextId };
    }

    const nextSelectedProfileId = getSelectedProfileIdForPlatform(platform) ?? Object.keys(nextProfiles)[0] ?? null;
    await upsertProfiles(nextProfiles, nextSelectedProfileId, platform);
    showToast(`Imported ${Object.keys(imported).length} ${platform} profile(s).`, 'success');
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'Could not import profiles.', 'error');
  }

  event.currentTarget.value = '';
  render();
}

// ---------------- rendering ----------------

function renderLoadingShell() {
  return h('div', { class: 'shell loading-shell' }, [h('div', { class: 'spinner' }), h('p', {}, 'Loading workspace...')]);
}

function renderBrandHeader(chipLabel = null) {
  return h('header', { class: 'brand-header' }, [
    h('div', { class: 'brand-left' }, [
      h('img', { class: 'brand-icon-img', src: 'icons/icon48.png', alt: '@nitin_ecom icon' }),
      h('div', { class: 'brand-title-block' }, [
        h('p', { class: 'brand-mark' }, EXTENSION_NAME),
        h('p', { class: 'brand-subtitle' }, EXTENSION_SUBTITLE),
      ]),
    ]),
    chipLabel
      ? h('span', { class: 'brand-chip' }, [h('span', { class: 'status-dot' }), chipLabel])
      : null,
  ]);
}

function renderContactCard(deviceCode = '') {
  return h('div', { class: 'contact-box' }, [
    h('div', { class: 'contact-info' }, [
      h('strong', {}, 'For Activation Key Contact'),
      h('span', { class: 'contact-number' }, CONTACT_PHONE),
    ]),
    h('div', { class: 'contact-actions' }, [
      h(
        'button',
        {
          type: 'button',
          class: 'copy-button small',
          onclick: () => copyText(CONTACT_PHONE, 'Contact number copied!'),
        },
        'Copy',
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'wa-button',
          onclick: () => openWhatsAppSupport(deviceCode),
        },
        'WhatsApp',
      ),
    ]),
  ]);
}

function renderActivationScreen() {
  const isMismatch = state.view.licenseReason === 'device_mismatch';

  return h('div', { class: 'shell' }, [
    renderBrandHeader('Locked'),
    h('div', { class: 'activation-card' }, [
      h('div', { class: 'activation-top' }, [
        h('div', { class: 'activation-lock' }, '\u2726'),
        h('div', {}, [
          h('h1', {}, isMismatch ? 'New PC Detected' : 'Activate Extension'),
          h(
            'p',
            {},
            isMismatch
              ? 'Copied from another PC — enter a fresh OTP for this PC.'
              : 'Enter your one-time OTP to unlock Meesho & Flipkart.',
          ),
        ]),
      ]),
      h('label', { class: 'field' }, [
        h('span', {}, 'Your Device Code'),
        h('div', { class: 'code-row' }, [
          h('input', {
            type: 'text',
            readonly: true,
            value: state.view.deviceCode,
            onclick: (e) => e.target.select(),
          }),
          h(
            'button',
            {
              type: 'button',
              class: 'copy-button',
              onclick: () => copyText(state.view.deviceCode, 'Device Code copied!'),
            },
            'Copy',
          ),
        ]),
      ]),
      h('form', { onsubmit: handleActivate }, [
        h('label', { class: 'field' }, [
          h('span', {}, 'Activation OTP'),
          h('input', {
            type: 'text',
            class: 'otp-input',
            placeholder: 'XXXX-XXXX or 6-digit PIN',
            autocomplete: 'off',
            spellcheck: 'false',
            value: state.otpDraft,
            oninput: (e) => {
              state.otpDraft = e.target.value.toUpperCase();
              state.activationError = '';
            },
          }),
        ]),
        state.activationError ? h('div', { class: 'activation-error' }, state.activationError) : null,
        h(
          'button',
          {
            type: 'submit',
            class: 'primary-button',
            disabled: state.activating,
          },
          state.activating ? 'Verifying...' : 'Unlock This PC',
        ),
      ]),
      h('div', { class: 'trust-grid' }, [
        h('div', {}, [
          h('strong', {}, 'One-Time PC Lock'),
          h('span', {}, 'Locked strictly to this PC only.'),
        ]),
        h('div', {}, [
          h('strong', {}, 'Instant Activation'),
          h('span', {}, 'Pay via UPI and get OTP on WhatsApp.'),
        ]),
      ]),
    ]),
    h('div', { class: 'payment-card' }, [
      h('div', { class: 'payment-header' }, [
        h('h2', {}, 'Get Activation Key / Pay'),
        h('span', { class: 'upi-pill' }, 'UPI Instant'),
      ]),
      renderContactCard(state.view.deviceCode),
      h('div', { class: 'qr-frame' }, [
        h('img', {
          class: 'qr-image',
          src: UPI_QR_PATH,
          alt: 'UPI Payment QR Code - ATTITUDE POINT',
        }),
      ]),
      h('div', { class: 'upi-id-row' }, [
        h('span', { class: 'upi-id-text' }, UPI_ID),
        h(
          'button',
          {
            type: 'button',
            class: 'copy-button small',
            onclick: () => copyText(UPI_ID, 'UPI ID copied!'),
          },
          'Copy UPI',
        ),
      ]),
      h(
        'p',
        { class: 'payment-note' },
        `After payment, send the screenshot + Device Code on WhatsApp (${CONTACT_PHONE}) to get your OTP.`,
      ),
    ]),
  ]);
}

function renderPlatformSwitcher() {
  const activePlatform = getActivePlatform();
  return h('div', { class: 'platform-switcher', role: 'group', 'aria-label': 'Platform' }, [
    h(
      'button',
      {
        class: activePlatform === PLATFORMS.meesho ? 'platform-button active' : 'platform-button',
        onclick: () => switchPlatform(PLATFORMS.meesho),
      },
      'Meesho',
    ),
    h(
      'button',
      {
        class: activePlatform === PLATFORMS.flipkart ? 'platform-button active flipkart' : 'platform-button',
        onclick: () => switchPlatform(PLATFORMS.flipkart),
      },
      'Flipkart',
    ),
  ]);
}

function renderTabBar() {
  const tabs = ['profiles', 'defaults', 'tools', 'more'];
  return h(
    'div',
    { class: 'tab-bar' },
    tabs.map((tab) =>
      h(
        'button',
        {
          class: state.settings.lastTab === tab ? 'tab-button active' : 'tab-button',
          onclick: () => {
            persistSettings({ lastTab: tab }).then(render);
          },
        },
        tab,
      ),
    ),
  );
}

function renderProfilesTab() {
  const platform = getActivePlatform();
  const profiles = getProfilesForPlatform(platform);
  const selectedProfileId = getSelectedProfileIdForPlatform(platform);
  const selectedProfile = getSelectedProfile(platform);

  const select = h(
    'select',
    {
      onchange: (e) => {
        setSelectedProfileIdForPlatform(e.target.value || null, platform);
        persistSettings({}).then(render);
      },
    },
    [
      h('option', { value: '' }, `Select a ${platform === PLATFORMS.flipkart ? 'Flipkart' : 'Meesho'} profile`),
      ...Object.values(profiles).map((profile) =>
        h('option', { value: profile.id, selected: profile.id === selectedProfileId }, profile.name),
      ),
    ],
  );

  const renameRow = state.renameMode
    ? h('div', { class: 'row' }, [
        h('input', {
          value: state.renameDraft,
          placeholder: 'Profile name',
          oninput: (e) => {
            state.renameDraft = e.target.value;
          },
        }),
        h('button', { class: 'icon-button success', onclick: handleCreateOrRenameProfile }, '\u2713'),
        h(
          'button',
          {
            class: 'icon-button danger',
            onclick: () => {
              state.renameMode = null;
              state.renameDraft = '';
              render();
            },
          },
          '\u2715',
        ),
      ])
    : null;

  const deleteConfirm = state.deleteConfirming
    ? h('div', { class: 'confirm-card' }, [
        h('p', {}, 'Delete the current profile?'),
        h('div', { class: 'meta-actions' }, [
          h('button', { class: 'ghost-button small danger-text', onclick: handleDeleteProfile }, 'Yes, delete'),
          h(
            'button',
            {
              class: 'ghost-button small',
              onclick: () => {
                state.deleteConfirming = false;
                render();
              },
            },
            'Cancel',
          ),
        ]),
      ])
    : null;

  return h('section', { class: 'panel-section' }, [
    h('div', { class: 'profile-card' }, [
      h('div', { class: 'row' }, [
        select,
        h(
          'button',
          {
            class: 'icon-button',
            onclick: () => {
              state.renameMode = 'create';
              state.renameDraft = '';
              render();
            },
          },
          '+',
        ),
      ]),
      renameRow,
      h('div', { class: 'meta-row' }, [
        h(
          'button',
          {
            class: 'field-chip',
            onclick: () => {
              state.showCapturedFields = !state.showCapturedFields;
              render();
            },
          },
          selectedProfile ? `${formatFieldCount(selectedProfile)} ${state.showCapturedFields ? '▲' : '▼'}` : formatFieldCount(selectedProfile),
        ),
        h('div', { class: 'meta-actions' }, [
          h(
            'button',
            {
              class: 'ghost-button small',
              disabled: !selectedProfile,
              onclick: () => {
                if (!selectedProfile) return;
                state.renameMode = 'rename';
                state.renameDraft = selectedProfile.name;
                render();
              },
            },
            'Rename',
          ),
          h(
            'button',
            {
              class: 'ghost-button small danger-text',
              disabled: !selectedProfile,
              onclick: () => {
                state.deleteConfirming = true;
                render();
              },
            },
            'Delete',
          ),
        ]),
      ]),
      deleteConfirm,
      state.showCapturedFields && selectedProfile
        ? h('div', { class: 'report-card' }, [
            selectedProfile.fields.length === 0
              ? h('p', { class: 'report-list' }, 'No fields captured yet.')
              : h(
                  'p',
                  { class: 'report-list' },
                  selectedProfile.fields
                    .map((f) => `${f.selector.replace(/^FK_(?:LABEL|SELECT):/, '').split('||')[0]}: ${String(f.value ?? '').slice(0, 40)}`)
                    .join(' | '),
                ),
          ])
        : null,
    ]),
    state.lastAutofillReport
      ? h('div', { class: 'report-card' }, [
          h(
            'p',
            { class: 'report-summary' },
            `Filled: ${state.lastAutofillReport.filled} · Unchanged: ${state.lastAutofillReport.unchanged} · Missed: ${state.lastAutofillReport.problems.length}`,
          ),
          state.lastAutofillReport.tabTrace?.length > 0
            ? h('p', { class: 'report-list' }, state.lastAutofillReport.tabTrace.join(' → '))
            : null,
          state.lastAutofillReport.problems.length > 0
            ? h('p', { class: 'report-list' }, `Missed/Failed: ${state.lastAutofillReport.problems.join(', ')}`)
            : h('p', { class: 'report-list' }, 'All captured fields matched cleanly (unchanged fields already had the same value).'),
        ])
      : null,
    h('div', { class: 'action-stack' }, [
      state.captureRunning
        ? h('button', { class: 'secondary-button', onclick: handleStopCapture }, 'Stop Capture')
        : h('button', { class: 'secondary-button', onclick: handleCapture }, 'Capture Fields'),
      h('button', { class: 'secondary-button', onclick: handleAutoCapture }, 'Auto Capture'),
      state.autofillRunning
        ? h('button', { class: 'primary-button', onclick: handleStopAutofill }, 'Stop Autofill')
        : h('button', { class: 'primary-button', onclick: handleAutofill }, 'Autofill Now'),
    ]),
  ]);
}

function renderDefaultsTab() {
  const platform = getActivePlatform();
  const defaults = getDefaultsForPlatform(platform);
  const fieldGroups = platform === PLATFORMS.flipkart ? FLIPKART_DEFAULT_FIELD_GROUPS : DEFAULT_FIELD_GROUPS;

  const groups = fieldGroups.map((group) => {
    const isPacker = group.label === 'Packer Details';
    const checkboxRow = isPacker
      ? h('label', { class: 'checkbox-row' }, [
          h('input', {
            type: 'checkbox',
            checked: Boolean(defaults.__packerSameAsMfr),
            onchange: (e) => {
              handleDefaultsChange('__packerSameAsMfr', e.target.checked);
              render();
            },
          }),
          h('span', {}, 'Same as Manufacturer'),
        ])
      : null;

    const fields = group.fields.map((field) => {
      const disabled = isPacker && Boolean(defaults.__packerSameAsMfr);
      const mirroredValue =
        disabled && field.key.startsWith('packer_')
          ? defaults[field.key.replace('packer_', 'manufacturer_')] ?? ''
          : defaults[field.key] ?? '';

      return h('label', { class: 'field' }, [
        h('span', {}, field.label),
        h('input', {
          type: field.type,
          placeholder: field.placeholder,
          value: String(mirroredValue),
          disabled,
          oninput: (e) => handleDefaultsChange(field.key, e.target.value),
        }),
      ]);
    });

    return h('article', { class: 'settings-card' }, [
      h('div', { class: 'settings-heading' }, [
        h('h2', {}, group.label),
        group.label === 'Importer Details' ? h('span', { class: 'soft-tag' }, 'optional') : null,
      ]),
      checkboxRow,
      h('div', { class: 'settings-grid' }, fields),
    ]);
  });

  return h('section', { class: 'panel-section' }, [
    h(
      'p',
      { class: 'section-hint' },
      `Saved per platform (${platform === PLATFORMS.flipkart ? 'Flipkart' : 'Meesho'}). Applied to every autofill run unless captured explicitly.`,
    ),
    ...groups,
    h('button', { class: 'primary-button', onclick: handleSaveDefaults }, 'Save Defaults'),
  ]);
}

function renderToolsTab() {
  const isMeesho = getActivePlatform() === PLATFORMS.meesho;
  return h('section', { class: 'panel-section' }, [
    h('article', { class: 'settings-card' }, [
      h('div', { class: 'settings-heading' }, [h('h2', {}, 'Quick Tools')]),
      h('div', { class: 'toggle-row' }, [
        h('span', {}, 'Dark Mode'),
        h(
          'button',
          { class: state.settings.themeMode ? 'toggle active' : 'toggle', onclick: () => handleToggleTool('themeMode') },
          state.settings.themeMode ? 'On' : 'Off',
        ),
      ]),
      h('div', { class: 'toggle-row' }, [
        h('span', {}, 'Stats Bar'),
        h(
          'button',
          { class: state.settings.statsBarEnabled ? 'toggle active' : 'toggle', onclick: () => handleToggleTool('statsBarEnabled') },
          state.settings.statsBarEnabled ? 'On' : 'Off',
        ),
      ]),
    ]),
    h('article', { class: 'settings-card' }, [
      h('div', { class: 'settings-heading' }, [h('h2', {}, 'On-page Utilities')]),
      h('div', { class: 'action-stack' }, [
        h('button', { class: 'secondary-button', onclick: () => handleOpenTool('OPEN_PROFIT_CALCULATOR') }, 'Open Profit Calculator'),
        isMeesho ? h('button', { class: 'secondary-button', onclick: () => handleOpenTool('OPEN_AUTO_ORDER_ACCEPTER') }, 'Open Auto Order Accepter') : null,
        h('button', { class: 'secondary-button', onclick: handleShortcutHelp }, 'Open Shortcut Help'),
      ]),
    ]),
    h('article', { class: 'settings-card' }, [
      h('div', { class: 'settings-heading' }, [h('h2', {}, 'Keyboard Shortcuts')]),
      h('dl', { class: 'details-list' }, [
        h('div', {}, [h('dt', {}, 'Profit Calculator'), h('dd', {}, 'Ctrl+Shift+K')]),
        h('div', {}, [h('dt', {}, 'Toggle Dark Mode'), h('dd', {}, 'Ctrl+Shift+D')]),
        h('div', {}, [h('dt', {}, 'Shortcut Help'), h('dd', {}, 'Ctrl+Shift+H')]),
      ]),
    ]),
  ]);
}

function renderMoreTab() {
  const policyLinks = [];
  if (SUPPORT_PAGE_URL) policyLinks.push(h('button', { class: 'secondary-button', onclick: () => openExternalUrl(SUPPORT_PAGE_URL) }, 'Open Support'));
  if (PRIVACY_POLICY_URL) policyLinks.push(h('button', { class: 'secondary-button', onclick: () => openExternalUrl(PRIVACY_POLICY_URL) }, 'Privacy Policy'));
  if (TERMS_OF_SERVICE_URL)
    policyLinks.push(h('button', { class: 'secondary-button', onclick: () => openExternalUrl(TERMS_OF_SERVICE_URL) }, 'Terms Of Service'));
  if (REFUND_POLICY_URL) policyLinks.push(h('button', { class: 'secondary-button', onclick: () => openExternalUrl(REFUND_POLICY_URL) }, 'Refund Policy'));

  const fileInputLabel = h('label', { class: 'secondary-button file-input-label' }, [
    'Import Profiles',
    h('input', { type: 'file', accept: '.json', onchange: handleImportProfiles }),
  ]);

  return h('section', { class: 'panel-section' }, [
    h('article', { class: 'settings-card' }, [
      h('div', { class: 'settings-heading' }, [
        h('h2', {}, 'License'),
        h('span', { class: 'license-badge' }, `Active \u00B7 ${state.view.plan || 'Lifetime'}`),
      ]),
      state.view.expiresAt
        ? h('p', { class: 'section-hint', style: 'margin-top:8px' }, `Expires: ${new Date(state.view.expiresAt).toLocaleDateString()}`)
        : null,
      h('label', { class: 'field' }, [
        h('span', {}, 'Device Code (Locked to this PC)'),
        h('div', { class: 'code-row' }, [
          h('input', {
            type: 'text',
            readonly: true,
            value: state.view.deviceCode,
            onclick: (e) => e.target.select(),
          }),
          h(
            'button',
            {
              type: 'button',
              class: 'copy-button',
              onclick: () => copyText(state.view.deviceCode, 'Device Code copied!'),
            },
            'Copy',
          ),
        ]),
      ]),
    ]),
    h('article', { class: 'settings-card' }, [
      h('div', { class: 'settings-heading' }, [h('h2', {}, 'Support & Renewal')]),
      h('div', { style: 'margin-top:10px' }, [renderContactCard(state.view.deviceCode)]),
    ]),
    h('article', { class: 'settings-card' }, [
      h('div', { class: 'settings-heading' }, [h('h2', {}, 'Profile Backup')]),
      h('div', { class: 'action-stack' }, [h('button', { class: 'secondary-button', onclick: handleExportProfiles }, 'Export Profiles'), fileInputLabel]),
    ]),
    policyLinks.length
      ? h('article', { class: 'settings-card' }, [h('div', { class: 'settings-heading' }, [h('h2', {}, 'Support And Policies')]), h('div', { class: 'action-stack' }, policyLinks)])
      : null,
  ]);
}

function renderMainScreen() {
  let tabContent;
  if (state.settings.lastTab === 'profiles') tabContent = renderProfilesTab();
  else if (state.settings.lastTab === 'defaults') tabContent = renderDefaultsTab();
  else if (state.settings.lastTab === 'tools') tabContent = renderToolsTab();
  else tabContent = renderMoreTab();

  const isFlipkart = getActivePlatform() === PLATFORMS.flipkart;

  return h('div', { class: isFlipkart ? 'shell theme-flipkart' : 'shell theme-meesho' }, [
    renderBrandHeader(isFlipkart ? 'Flipkart' : 'Meesho'),
    renderPlatformSwitcher(),
    renderTabBar(),
    tabContent,
  ]);
}

function render() {
  root.innerHTML = '';
  if (state.view.loading) {
    root.appendChild(renderLoadingShell());
    return;
  }

  if (!state.view.activated) {
    root.appendChild(renderActivationScreen());
    return;
  }

  root.appendChild(renderMainScreen());
}

// ---------------- message listener (capture completion from content script) ----------------

chrome.runtime.onMessage.addListener((message) => {
  if (message.type === 'CAPTURE_COMPLETED') {
    state.captureRunning = false;
    getPersistedSettings().then((persisted) => {
      state.settings = persisted;
      render();
    });
    showToast('Field captured and saved.', 'success');
  }
});

// ---------------- hydrate ----------------

async function hydrate() {
  const status = await getLicenseStatus({ forceRemote: true });
  if (!status.valid) {
    state.view = {
      loading: false,
      activated: false,
      deviceCode: status.deviceCode,
      licenseReason: status.reason,
      plan: 'Lifetime',
      expiresAt: null,
      activatedAt: null,
    };
    state.activationError = licenseErrorMessage(status.reason, status.message);
    render();
    return;
  }

  const [persisted, activeTab] = await Promise.all([getPersistedSettings(), getActiveTab()]);
  const detectedPlatform = activeTab?.url ? detectPlatformFromUrl(activeTab.url) : null;
  const selectedPlatform = detectedPlatform || persisted.selectedPlatform || PLATFORMS.meesho;

  state.view = {
    loading: false,
    activated: true,
    deviceCode: status.deviceCode,
    licenseReason: status.reason,
    plan: status.plan || 'Lifetime',
    expiresAt: status.expiresAt ?? null,
    activatedAt: status.activatedAt ?? null,
  };
  state.settings = {
    ...persisted,
    selectedPlatform,
  };
  render();
}

render();
void hydrate();
