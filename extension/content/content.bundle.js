(() => {
  'use strict';

  // ---------- editableFields.ts ----------
  const NON_EDITABLE_INPUT_TYPES = new Set([
    'button',
    'file',
    'hidden',
    'image',
    'reset',
    'submit',
  ]);

  const IGNORED_ANCESTOR_SELECTOR =
    '.nitin-ecom-overlay-panel, .nitin-ecom-stats-bar, [id^="__listify_"]';

  const EDITABLE_FIELD_SELECTOR = [
    'input',
    'textarea',
    'select',
    'button[aria-haspopup="listbox"]',
    'button[aria-haspopup="dialog"][id^="product-"]',
    'button[aria-haspopup="dialog"][aria-controls$="-multi-dropdown-options"]',
    'button[data-testid="trigger-single-select"]',
    'button[data-testid="trigger-multi-select"]',
    '[role="combobox"]',
    '[role="textbox"]',
    '[role="checkbox"]',
    '[role="radio"]',
    '[contenteditable="true"]',
  ].join(', ');

  function isFlipkartPage() {
    return window.location.hostname === 'seller.flipkart.com';
  }

  function isIgnoredExtensionNode(node) {
    return node instanceof Element && Boolean(node.closest(IGNORED_ANCESTOR_SELECTOR));
  }

  function isTickControl(node) {
    if (node instanceof HTMLInputElement && (node.type === 'checkbox' || node.type === 'radio')) {
      return true;
    }

    if (node instanceof Element) {
      const role = node.getAttribute('role');
      return role === 'checkbox' || role === 'radio';
    }

    return false;
  }

  function isControlChecked(node) {
    if (node instanceof HTMLInputElement && (node.type === 'checkbox' || node.type === 'radio')) {
      return node.checked || node.getAttribute('aria-checked') === 'true';
    }

    if (node instanceof Element) {
      return node.getAttribute('aria-checked') === 'true';
    }

    return false;
  }

  function isInsideDropdownPopup(node) {
    return (
      node instanceof Element &&
      Boolean(
        node.closest(
          '[data-is-open="true"], [role="listbox"], [role="dialog"], [id$="-multi-dropdown-options"], [popover], [data-testid="content-single-select"], [data-testid="content-multi-select"]',
        ),
      )
    );
  }

  function isFlipkartIgnoredNode(node) {
    if (!(node instanceof Element) || !isFlipkartPage()) {
      return false;
    }

    if (
      node.closest(
        '[role="tabpanel"][aria-hidden="true"], [hidden], [popover], [data-testid="content-single-select"], [data-testid="content-multi-select"], .grecaptcha-badge, [data-testid="searchBox"], fieldset#partner-context-segmented-control',
      )
    ) {
      return true;
    }

    if (node.id && (node.id.startsWith('g-recaptcha-response') || node.id === 'checkmarkgroup-search' || node.id.endsWith('-search'))) {
      return true;
    }

    if (node instanceof HTMLInputElement && (node.getAttribute('placeholder') ?? '').trim().toLowerCase() === 'search for sku id') {
      return true;
    }

    return false;
  }

  function isDropdownSearchInput(node) {
    if (!(node instanceof HTMLInputElement)) {
      return false;
    }

    if (node.id.startsWith('product-')) {
      return false;
    }

    if (node.id === 'checkmarkgroup-search' || node.id.endsWith('-search')) {
      return true;
    }

    if (!isInsideDropdownPopup(node)) {
      return false;
    }

    const placeholder = (node.getAttribute('placeholder') ?? '').toLowerCase();
    return placeholder.includes('search') || !node.id;
  }

  function isVisibleEditableNode(node) {
    if (!(node instanceof HTMLElement) || isIgnoredExtensionNode(node) || isFlipkartIgnoredNode(node)) {
      return false;
    }

    if (('disabled' in node && node.disabled) || node.getAttribute('aria-disabled') === 'true') {
      return false;
    }

    if (node instanceof HTMLInputElement) {
      const type = (node.getAttribute('type') ?? 'text').toLowerCase();
      if (NON_EDITABLE_INPUT_TYPES.has(type) || isDropdownSearchInput(node)) {
        return false;
      }
    }

    if (isTickControl(node) && isInsideDropdownPopup(node)) {
      return false;
    }

    const style = window.getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden') {
      return false;
    }

    const rect = node.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return true;
    }

    if (isTickControl(node)) {
      const labelRect = node.closest('label')?.getBoundingClientRect();
      return Boolean(labelRect && labelRect.width > 0 && labelRect.height > 0);
    }

    if (node.classList.contains('rti--input')) {
      const pillsRect = node.closest('.rti--container')?.getBoundingClientRect();
      return Boolean(pillsRect && pillsRect.width > 0 && pillsRect.height > 0);
    }

    return false;
  }

  function isCaptureEditableNode(node) {
    if (isVisibleEditableNode(node)) {
      return true;
    }

    if (
      isFlipkartPage() &&
      node instanceof HTMLInputElement &&
      node.classList.contains('rti--input') &&
      !isIgnoredExtensionNode(node) &&
      !isFlipkartIgnoredNode(node)
    ) {
      const container = node.closest('.rti--container');
      if (container instanceof HTMLElement && !isFlipkartIgnoredNode(container)) {
        const containerStyle = window.getComputedStyle(container);
        const containerRect = container.getBoundingClientRect();
        return (
          containerStyle.display !== 'none' &&
          containerStyle.visibility !== 'hidden' &&
          containerRect.width > 0 &&
          containerRect.height > 0
        );
      }
    }

    return false;
  }

  function countEditableFields(root = document) {
    return Array.from(root.querySelectorAll(EDITABLE_FIELD_SELECTOR)).filter(isCaptureEditableNode).length;
  }

  // ---------- selectorEngine.ts ----------
  const SELECT_LIKE_PLACEHOLDERS = new Set(['select']);
  const LEGACY_KEY_TO_MERLIN_ID = {
    multipack: 'pack_of',
  };

  function getMerlinSelectWrapper(node) {
    if (!(node instanceof Element)) {
      return null;
    }

    return node.closest('[data-is-open], .group\\/select');
  }

  function getMerlinHiddenInput(node) {
    if (node instanceof HTMLInputElement && node.type === 'hidden') {
      return node;
    }

    return getMerlinSelectWrapper(node)?.querySelector('input[type="hidden"]') ?? null;
  }

  function getMerlinTriggerButton(node) {
    if (
      node instanceof HTMLButtonElement &&
      (node.getAttribute('aria-haspopup') === 'listbox' ||
        (node.getAttribute('aria-haspopup') === 'dialog' &&
          (node.id.startsWith('product-') || Boolean(node.getAttribute('aria-controls')?.endsWith('-multi-dropdown-options')))))
    ) {
      return node;
    }

    if (node instanceof HTMLInputElement && node.type === 'hidden') {
      return (
        getMerlinSelectWrapper(node)?.querySelector('button[aria-haspopup="listbox"], button[aria-haspopup="dialog"]') ??
        node.parentElement?.querySelector('button[aria-haspopup="listbox"], button[aria-haspopup="dialog"]') ??
        null
      );
    }

    return null;
  }

  function makeUniqueSelector(selector, node) {
    const matches = Array.from(document.querySelectorAll(selector));
    const index = matches.findIndex((entry) => entry === node);
    return index > 0 ? `${selector}||${index}` : selector;
  }

  function getSizeRowText(element) {
    const tableRow = element.closest('tr');
    if (tableRow) {
      const firstCell = tableRow.querySelector('td[data-is-first-column="true"]');
      const cellText = normalizeText(firstCell?.textContent ?? '');
      if (cellText) {
        return cellText;
      }
    }

    let current = element;
    let depth = 10;

    while (current && depth > 0) {
      if (current.className && typeof current.className === 'string' && current.className.includes('css-1hw3sau')) {
        const text = current.querySelector('p.css-twqx64')?.textContent?.trim();
        if (text) {
          return text;
        }
      }

      current = current.parentElement;
      depth -= 1;
    }

    return null;
  }

  function isStableElementId(id) {
    if (!id) {
      return false;
    }

    if (id.startsWith('product-')) {
      return true;
    }

    return !/\d{4,}/.test(id) && !/^mui-\d+/.test(id);
  }

  function getPathTo(node) {
    if (isStableElementId(node.id)) {
      return `#${CSS.escape(node.id)}`;
    }

    if (node === document.body) {
      return node.tagName.toLowerCase();
    }

    const siblings = node.parentElement?.children ?? [];
    let sameTagIndex = 0;
    for (let index = 0; index < siblings.length; index += 1) {
      const sibling = siblings[index];
      if (sibling === node) {
        return `${getPathTo(node.parentElement)} > ${node.tagName.toLowerCase()}:nth-of-type(${sameTagIndex + 1})`;
      }

      if (sibling.tagName === node.tagName) {
        sameTagIndex += 1;
      }
    }

    return node.tagName.toLowerCase();
  }

  function isWizardNavigationControl(target) {
    if (!(target instanceof HTMLElement)) {
      return false;
    }

    if (target.closest('[role="tab"]')) {
      return true;
    }

    const button = target.closest('button, [role="button"]');
    if (!button || button.getAttribute('aria-haspopup') || button.getAttribute('data-testid')?.startsWith('trigger-')) {
      return false;
    }

    const label = normalizeText(button.textContent ?? '').toLowerCase();
    if (['next', 'back', 'save & exit'].includes(label)) {
      return true;
    }

    if (button.hasAttribute('aria-controls') && button.hasAttribute('aria-expanded')) {
      return true;
    }

    return false;
  }

  function resolveCaptureControl(target) {
    const el = target instanceof HTMLElement ? target : target instanceof Element ? target.parentElement : null;
    if (!el || isIgnoredExtensionNode(el) || isFlipkartIgnoredNode(el) || isWizardNavigationControl(el)) {
      return null;
    }

    if (isFlipkartPage()) {
      const pillsContainer = el.closest('.rti--container');
      const pillsInput = pillsContainer?.querySelector('.rti--input');
      if (pillsInput instanceof HTMLElement) {
        return pillsInput;
      }

      const formWrapper = el.closest(
        '[class*="AttributeItemFormElementWrapper"], [class*="AttributeItemFieldContainer"], [class*="EditAttributeFieldWrapper"]',
      );
      if (formWrapper && !formWrapper.closest('[class*="AttributeItemQualifierWrapper"]')) {
        const wrapperPillsInput = formWrapper.querySelector('.rti--container .rti--input, .rti--input');
        if (wrapperPillsInput instanceof HTMLElement) {
          return wrapperPillsInput;
        }
      }
    }

    const directControl = el.closest(
      'button[data-testid="trigger-single-select"], button[data-testid="trigger-multi-select"], button[aria-haspopup="listbox"], button[aria-haspopup="dialog"][id^="product-"], button[aria-haspopup="dialog"][aria-controls$="-multi-dropdown-options"], [role="combobox"], [role="checkbox"], [role="radio"], input:not([type="hidden"]), textarea, select, [contenteditable="true"]',
    );
    if (directControl) {
      return directControl;
    }

    const labelTick = el.closest('label')?.querySelector('input[type="checkbox"], input[type="radio"], [role="checkbox"], [role="radio"]');
    if (labelTick instanceof HTMLElement) {
      return labelTick;
    }

    return el;
  }

  // ---------- flipkartHelpers ----------
  function normalizeFlipkartLabel(label) {
    return normalizeText(label)
      .replace(/\*+$/g, '')
      .replace(/\s*\(optional\)\s*$/i, '')
      .replace(/:+$/g, '')
      .trim()
      .toLowerCase();
  }

  function getFlipkartAttributeWrapper(node) {
    if (!(node instanceof Element)) {
      return null;
    }

    return node.closest(
      '[class*="EditAttributeItemWrapper"], [class*="AttributeWrapper"], [data-testid="attribute-wrapper"]',
    );
  }

  function getFlipkartAttributeLabel(node) {
    const wrapper = getFlipkartAttributeWrapper(node);
    const labelNode = wrapper?.querySelector('[class*="AttributeItemLabelName"]');
    const rawLabel = normalizeText(labelNode?.textContent ?? '')
      .replace(/\*+$/g, '')
      .replace(/:+$/g, '')
      .trim();
    if (rawLabel) {
      return rawLabel;
    }

    if (node instanceof Element) {
      const explicitLabel = normalizeText(
        node.getAttribute('aria-label') ||
          node.getAttribute('name') ||
          node.getAttribute('placeholder') ||
          node.closest('label')?.textContent ||
          '',
      )
        .replace(/\*+$/g, '')
        .trim();
      if (explicitLabel) {
        return explicitLabel;
      }
    }

    return '';
  }

  function getFlipkartPopover(triggerButton) {
    if (!(triggerButton instanceof Element)) {
      return null;
    }

    return (
      triggerButton.parentElement?.querySelector(
        '[data-testid="content-single-select"], [data-testid="content-multi-select"], [popover]',
      ) ?? null
    );
  }

  function getFlipkartSingleSelectRadioName(triggerButton) {
    const popup = getFlipkartPopover(triggerButton);
    const radio = popup?.querySelector('input[type="radio"][name]');
    return radio?.getAttribute('name')?.trim() ?? '';
  }

  function collectVisibleFlipkartControls(root = document) {
    return Array.from(root.querySelectorAll(EDITABLE_FIELD_SELECTOR)).filter(isCaptureEditableNode);
  }

  function getFlipkartStableSelector(element) {
    if (element instanceof Element && element.matches('button[data-testid="trigger-single-select"]')) {
      const radioName = getFlipkartSingleSelectRadioName(element);
      if (radioName) {
        return `FK_SELECT:${radioName}`;
      }
    }

    const label = getFlipkartAttributeLabel(element);
    if (label) {
      const normalizedTarget = normalizeFlipkartLabel(label);
      if (isTickControl(element)) {
        const optionText = normalizeText(
          element.getAttribute('value') || element.closest('label')?.textContent || '',
        );
        return optionText ? `FK_LABEL:${label}::${optionText}` : `FK_LABEL:${label}`;
      }

      const base = `FK_LABEL:${label}`;
      const sameLabelNodes = collectVisibleFlipkartControls().filter((candidate) => {
        if (candidate instanceof Element && candidate.matches('button[data-testid="trigger-single-select"]')) {
          return false;
        }
        return normalizeFlipkartLabel(getFlipkartAttributeLabel(candidate)) === normalizedTarget;
      });
      const index = sameLabelNodes.findIndex((entry) => entry === element);
      return index > 0 ? `${base}||${index}` : base;
    }

    return null;
  }

  function parseFlipkartClauses(storedSelector) {
    const parts = storedSelector.split('||').map((part) => part.trim()).filter(Boolean);
    const clauses = [];

    for (const part of parts) {
      if (part.startsWith('FK_SELECT:')) {
        clauses.push({ kind: 'FK_SELECT', target: part.slice('FK_SELECT:'.length), index: 0 });
      } else if (part.startsWith('FK_LABEL:')) {
        clauses.push({ kind: 'FK_LABEL', target: part.slice('FK_LABEL:'.length), index: 0 });
      } else if (/^\d+$/.test(part) && clauses.length > 0) {
        clauses[clauses.length - 1].index = Number.parseInt(part, 10) || 0;
      }
    }

    return clauses;
  }

  function resolveFlipkartNode(storedSelector) {
    const clauses = parseFlipkartClauses(storedSelector);
    if (clauses.length === 0) {
      return null;
    }

    for (const clause of clauses) {
      if (clause.kind === 'FK_SELECT') {
        const radios = Array.from(document.querySelectorAll(`input[type="radio"][name="${CSS.escape(clause.target)}"]`));
        const triggers = [];
        for (const radio of radios) {
          const trigger = radio
            .closest('[data-testid="content-single-select"], [popover]')
            ?.parentElement?.querySelector('button[data-testid="trigger-single-select"]');
          if (trigger && isVisibleEditableNode(trigger) && !triggers.includes(trigger)) {
            triggers.push(trigger);
          }
        }
        if (triggers.length > 0) {
          return triggers[clause.index] ?? triggers[0];
        }
      }

      if (clause.kind === 'FK_LABEL') {
        const [rawLabel, optionValue] = clause.target.split('::');
        const normalizedTarget = normalizeFlipkartLabel(rawLabel);
        const visibleNodes = collectVisibleFlipkartControls();

        let matches = visibleNodes.filter((candidate) => {
          if (candidate instanceof Element && candidate.closest('[class*="AttributeItemQualifierWrapper"]')) {
            return false;
          }
          if (normalizeFlipkartLabel(getFlipkartAttributeLabel(candidate)) !== normalizedTarget) {
            return false;
          }
          if (optionValue && isTickControl(candidate)) {
            const candValue = normalizeText(candidate.getAttribute('value') || candidate.closest('label')?.textContent || '');
            return candValue.toLowerCase() === optionValue.toLowerCase();
          }
          return true;
        });

        if (
          matches.length === 0 &&
          !optionValue &&
          ['manufacturer details', 'packer details', 'importer details'].includes(normalizedTarget)
        ) {
          const entityKeyword = normalizedTarget.split(' ')[0];
          matches = visibleNodes.filter((candidate) =>
            normalizeFlipkartLabel(getFlipkartAttributeLabel(candidate)).includes(entityKeyword),
          );
        }

        if (matches.length > 0) {
          return matches[clause.index] ?? matches[0];
        }
      }
    }

    return null;
  }

  function stripRemoveButtonsFromClone(clone) {
    clone.querySelectorAll('svg').forEach((icon) => icon.remove());
    clone.querySelectorAll('button').forEach((btn) => {
      const btnText = normalizeText(btn.textContent ?? '');
      const aria = (btn.getAttribute('aria-label') ?? '').toLowerCase();
      if (!btnText || btnText.length <= 2 || /^[x×✕✗✕\-]+$/i.test(btnText) || aria.includes('remove') || aria.includes('close') || aria.includes('delete')) {
        btn.remove();
      }
    });
    return normalizeText(clone.textContent ?? '');
  }

  function getFlipkartTagTexts(pillsContainer, node = null) {
    let tags = Array.from(pillsContainer.querySelectorAll('.rti--tag'));
    if (tags.length === 0) {
      for (const child of Array.from(pillsContainer.children)) {
        if (!(child instanceof Element) || child.matches('input')) {
          continue;
        }
        if (!child.querySelector('input')) {
          tags.push(child);
        } else {
          for (const nested of Array.from(child.children)) {
            if (nested instanceof Element && !nested.matches('input') && !nested.querySelector('input')) {
              tags.push(nested);
            }
          }
        }
      }
    }
    if (tags.length === 0 && node instanceof Element) {
      const formWrapper = node.closest('[class*="AttributeItemFormElementWrapper"], [class*="AttributeItemFieldContainer"], [class*="EditAttributeFieldWrapper"]');
      if (formWrapper) {
        tags = Array.from(
          formWrapper.querySelectorAll('.rti--tag, [class*="Tag"], [class*="tag"], [class*="Pill"], [class*="pill"], [class*="Chip"], [class*="chip"], [class*="Badge"], [class*="badge"]'),
        ).filter(
          (el) =>
            !el.matches('.rti--container, .rti--input, .rti--helper-text, input, textarea') &&
            !el.closest('[class*="Tooltip"], [class*="Indicators"], [class*="Helper"], [class*="Hint"], [class*="Error"]') &&
            !el.querySelector('input'),
        );
      }
    }
    const results = [];
    for (const tag of tags) {
      const text = stripRemoveButtonsFromClone(tag.cloneNode(true));
      if (text && !results.includes(text)) {
        results.push(text);
      }
    }
    return results;
  }

  function getFlipkartOptionLabelText(inputNode) {
    if (inputNode.id) {
      const explicitLabel = inputNode
        .closest('[data-checkmark-position], [data-checkbox-position], li, [popover], [role="radiogroup"], ul')
        ?.querySelector(`label[for="${CSS.escape(inputNode.id)}"]`);
      if (explicitLabel) {
        return normalizeText(explicitLabel.textContent ?? '');
      }
    }
    return normalizeText(inputNode.closest('label')?.textContent ?? inputNode.parentElement?.querySelector('label')?.textContent ?? '');
  }

  function readFlipkartFieldValue(node) {
    if (node instanceof Element && node.matches('button[data-testid="trigger-single-select"]')) {
      const popup = getFlipkartPopover(node);
      const checkedRadio = popup?.querySelector('input[type="radio"]:checked');
      if (checkedRadio instanceof HTMLInputElement && checkedRadio.value !== '') {
        const label = normalizeText(
          checkedRadio.getAttribute('data-label') || getFlipkartOptionLabelText(checkedRadio) || checkedRadio.value,
        );
        if (label && !/^select(\s+one)?$/i.test(label)) {
          return label;
        }
      }

      const btnText = normalizeText(node.querySelector('[class*="ButtonText"]')?.textContent ?? node.textContent ?? '');
      return !btnText || /^select(\s+one)?$/i.test(btnText) ? '' : btnText;
    }

    if (node instanceof Element && node.matches('button[data-testid="trigger-multi-select"]')) {
      const popup = getFlipkartPopover(node);
      if (popup) {
        const checkedBoxes = Array.from(popup.querySelectorAll('input[type="checkbox"]:checked')).filter(
          (box) => !box.id.endsWith('-select_all'),
        );
        const values = checkedBoxes
          .map((box) => normalizeText(box.getAttribute('value') || getFlipkartOptionLabelText(box)))
          .filter(Boolean);
        if (values.length > 0) {
          return values.join(', ');
        }
      }

      const btnText = normalizeText(node.querySelector('[class*="ButtonText"]')?.textContent ?? node.textContent ?? '');
      return !btnText || /^select(\s+one)?$/i.test(btnText) ? '' : btnText;
    }

    const pillsContainer = node instanceof Element ? node.closest('.rti--container') : null;
    if (pillsContainer) {
      const tagTexts = getFlipkartTagTexts(pillsContainer, node);
      const rawInputVal = node instanceof HTMLInputElement ? normalizeText(node.value) : '';
      const combined = rawInputVal && !tagTexts.includes(rawInputVal) ? [...tagTexts, rawInputVal] : tagTexts;
      return combined.join(', ');
    }

    return null;
  }

  function getStableSelector(element) {
    if (!element) {
      return null;
    }

    if (isFlipkartPage()) {
      const fkSelector = getFlipkartStableSelector(element);
      if (fkSelector) {
        return fkSelector;
      }
    }

    const merlinButton = getMerlinTriggerButton(element);
    if (merlinButton) {
      const hiddenInput = getMerlinHiddenInput(merlinButton);
      if (hiddenInput && isStableElementId(hiddenInput.id)) {
        return `#${CSS.escape(hiddenInput.id)}`;
      }
      if (isStableElementId(merlinButton.id)) {
        return `#${CSS.escape(merlinButton.id)}`;
      }
    }

    const rowText = getSizeRowText(element);
    let selector = null;

    if (isStableElementId(element.id)) {
      if (element.id.startsWith('product-') && element.id.includes('%3A')) {
        return `#${CSS.escape(element.id)}`;
      }
      selector = rowText ? `[id="${CSS.escape(element.id)}"]` : `#${CSS.escape(element.id)}`;
    }

    if (!selector && element.getAttribute('name')) {
      const nameAttr = CSS.escape(element.getAttribute('name'));
      const valueAttr = element.getAttribute('value');
      if (isTickControl(element) && valueAttr) {
        selector = `${element.tagName.toLowerCase()}[name='${nameAttr}'][value='${CSS.escape(valueAttr)}']`;
      } else {
        selector = `${element.tagName.toLowerCase()}[name='${nameAttr}']`;
      }
    }

    if (!selector && element.getAttribute('placeholder')) {
      selector = `${element.tagName.toLowerCase()}[placeholder='${CSS.escape(element.getAttribute('placeholder'))}']`;
    }

    if (!selector) {
      const dataHook = element.getAttribute('data-testid') ?? element.getAttribute('data-cy');
      if (dataHook) {
        selector = `[data-testid='${CSS.escape(dataHook)}'], [data-cy='${CSS.escape(dataHook)}']`;
      }
    }

    if (!selector && element.className && typeof element.className === 'string') {
      const classNames = element.className
        .trim()
        .split(/\s+/)
        .filter((entry) => entry && !entry.startsWith('css-'));
      if (classNames.length > 0) {
        const candidate = `.${classNames.map((entry) => CSS.escape(entry)).join('.')}`;
        if (document.querySelectorAll(candidate).length === 1) {
          selector = candidate;
        }
      }
    }

    selector ??= getPathTo(element);
    const unique = makeUniqueSelector(selector, element);

    return rowText ? `SIZE:${rowText}::${unique}` : unique;
  }

  function parseStoredSelector(input) {
    let selector = input;
    let rowText;
    if (input.startsWith('SIZE:')) {
      const [, row, rawSelector] = input.match(/^SIZE:(.+?)::(.+)$/) ?? [];
      selector = rawSelector ?? input;
      rowText = row;
    }

    const [baseSelector, indexText] = selector.split('||');
    return {
      selector: baseSelector,
      index: indexText ? Number.parseInt(indexText, 10) || 0 : 0,
      rowText,
    };
  }

  function resolveNodeFromSelector(storedSelector) {
    if (isFlipkartPage() && (storedSelector.startsWith('FK_SELECT:') || storedSelector.startsWith('FK_LABEL:'))) {
      return resolveFlipkartNode(storedSelector);
    }

    const parsed = parseStoredSelector(storedSelector);
    const scope = parsed.rowText
      ? Array.from(document.querySelectorAll('tr, div, section')).find((candidate) =>
          candidate.textContent?.replace(/\s+/g, ' ').includes(parsed.rowText),
        ) ?? document
      : document;

    try {
      const matches = Array.from(scope.querySelectorAll(parsed.selector));
      if (matches.length > 0) {
        return matches[parsed.index] ?? matches[0] ?? null;
      }
    } catch {
      return null;
    }

    const legacyNameMatch = parsed.selector.match(/\[name=['"]([^'"]+)['"]\]/);
    if (legacyNameMatch) {
      const rawKey = legacyNameMatch[1];
      const merlinKey = LEGACY_KEY_TO_MERLIN_ID[rawKey] ?? rawKey;
      return document.getElementById(`product-0-${merlinKey}`);
    }

    return null;
  }

  function readFieldValue(node) {
    if (isFlipkartPage()) {
      const fkValue = readFlipkartFieldValue(node);
      if (fkValue !== null) {
        return fkValue;
      }
    }

    const merlinButton = getMerlinTriggerButton(node);
    if (merlinButton) {
      if (merlinButton.querySelector('[data-placeholder="true"]')) {
        return '';
      }

      const hiddenInput = getMerlinHiddenInput(node);
      const hiddenValue = hiddenInput?.value?.trim() ?? '';
      const buttonText = normalizeText(merlinButton.querySelector('span, p')?.textContent ?? merlinButton.textContent ?? '');
      const groupLabel = merlinButton.closest('[role="group"]')?.getAttribute('aria-label')?.trim() ?? '';

      if (groupLabel && buttonText.toLowerCase() === `select ${groupLabel.toLowerCase()}`) {
        return '';
      }

      if (/^select\s+select\s+/i.test(buttonText)) {
        return '';
      }

      if (hiddenInput && !hiddenValue && (!buttonText || /^select\s+/i.test(buttonText))) {
        return '';
      }

      return buttonText || hiddenValue;
    }

    if (isTickControl(node)) {
      return isControlChecked(node) ? 'true' : 'false';
    }

    if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement || node instanceof HTMLSelectElement) {
      return node.value.trim();
    }

    return normalizeText(node.textContent ?? '');
  }

  function delay(ms) {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
  }

  function normalizeText(value) {
    return (value ?? '').replace(/\s+/g, ' ').trim();
  }

  function setNativeValue(node, value) {
    const lastValue = node.value;
    const proto = node instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
    if (descriptor?.set) {
      descriptor.set.call(node, value);
    } else {
      node.value = value;
    }

    if (node._valueTracker && typeof node._valueTracker.setValue === 'function') {
      node._valueTracker.setValue(lastValue);
    }

    node.dispatchEvent(new Event('input', { bubbles: true }));
    node.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function isSelectLikeInput(node) {
    if (node.type !== 'text') {
      return false;
    }

    if (node.readOnly || node.getAttribute('aria-readonly') === 'true') {
      return true;
    }

    const placeholder = node.getAttribute('placeholder')?.trim().toLowerCase();
    return placeholder ? SELECT_LIKE_PLACEHOLDERS.has(placeholder) : false;
  }

  function isVisibleOption(node) {
    if (!(node instanceof Element) || isIgnoredExtensionNode(node)) {
      return false;
    }

    if (node.getAttribute('aria-hidden') === 'true') {
      return false;
    }

    const style = window.getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden') {
      return false;
    }

    const rect = node.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function getDirectText(node) {
    return Array.from(node.childNodes)
      .filter((child) => child.nodeType === Node.TEXT_NODE)
      .map((child) => child.textContent ?? '')
      .join(' ');
  }

  function matchesOptionText(node, value) {
    const normalizedValue = normalizeText(value);
    if (!normalizedValue) {
      return false;
    }

    return normalizeText(getDirectText(node)) === normalizedValue || normalizeText(node.textContent) === normalizedValue;
  }

  function matchOptionRank(candidateText, targetValue) {
    const candidate = normalizeText(candidateText);
    const target = normalizeText(targetValue);
    if (!candidate || !target) {
      return 0;
    }

    if (candidate === target) {
      return 1;
    }

    const candidateLower = candidate.toLowerCase();
    const targetLower = target.toLowerCase();
    if (candidateLower === targetLower) {
      return 2;
    }

    if (/^\d+(?:\.\d+)?%?$/.test(targetLower)) {
      const normalizedTargetNum = targetLower.replace(/%$/, '').trim();
      const normalizedCandidateNum = candidateLower
        .replace(/^gst[\s_-]*/i, '')
        .replace(/\s*%$/, '')
        .trim();
      if (normalizedCandidateNum === normalizedTargetNum) {
        return 3;
      }
    }

    if (
      targetLower.length >= 3 &&
      (candidateLower.startsWith(`${targetLower} `) ||
        candidateLower.startsWith(`${targetLower}-`) ||
        candidateLower.startsWith(`${targetLower}:`))
    ) {
      return 4;
    }

    return 0;
  }

  function findVisibleButton(label, root = document) {
    return Array.from(root.querySelectorAll('button, [role="button"]')).find(
      (entry) =>
        isVisibleOption(entry) &&
        !('disabled' in entry && entry.disabled) &&
        entry.getAttribute('aria-disabled') !== 'true' &&
        matchesOptionText(entry, label),
    );
  }

  function isInteractableTarget(node) {
    return (node instanceof HTMLInputElement && ['checkbox', 'radio'].includes(node.type)) || isVisibleOption(node);
  }

  function triggerElementClick(node) {
    const rect = node.getBoundingClientRect();
    const eventInit = {
      bubbles: true,
      cancelable: true,
      composed: true,
      view: window,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
    };

    if ('focus' in node && typeof node.focus === 'function') {
      node.focus({ preventScroll: true });
    }

    node.dispatchEvent(new PointerEvent('pointerover', { ...eventInit, pointerId: 1, pointerType: 'mouse' }));
    node.dispatchEvent(new PointerEvent('pointerenter', { ...eventInit, pointerId: 1, pointerType: 'mouse' }));
    node.dispatchEvent(new PointerEvent('pointerdown', { ...eventInit, pointerId: 1, pointerType: 'mouse' }));
    node.dispatchEvent(new MouseEvent('mouseover', eventInit));
    node.dispatchEvent(new MouseEvent('mouseenter', eventInit));
    node.dispatchEvent(new MouseEvent('mousedown', eventInit));
    node.dispatchEvent(new PointerEvent('pointerup', { ...eventInit, pointerId: 1, pointerType: 'mouse' }));
    node.dispatchEvent(new MouseEvent('mouseup', eventInit));

    if ('click' in node && typeof node.click === 'function') {
      node.click();
    } else {
      node.dispatchEvent(new MouseEvent('click', eventInit));
    }
  }

  function isCompactPopupOption(node) {
    const rect = node.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.width < 240 && rect.height < 96;
  }

  function getAdjacentPopupControl(node) {
    const siblingCandidates = [node.previousElementSibling, node.nextElementSibling]
      .filter((entry) => entry instanceof HTMLElement)
      .filter((entry) => isInteractableTarget(entry));

    return siblingCandidates[0] ?? null;
  }

  function getEmbeddedPopupVectorControl(node) {
    const vectorControl = node.querySelector('svg');
    return vectorControl && isVisibleOption(vectorControl) ? vectorControl : null;
  }

  function collectPopupInteractionTargets(node) {
    const targets = [];
    const seen = new Set();
    const pushTarget = (candidate) => {
      if (!candidate || seen.has(candidate) || !isInteractableTarget(candidate)) {
        return;
      }

      seen.add(candidate);
      targets.push(candidate);
    };

    let current = node;
    let depth = 0;

    while (current && depth < 6) {
      pushTarget(getEmbeddedPopupVectorControl(current));
      const embeddedInput = current.querySelector('input[type="checkbox"], input[type="radio"]');
      pushTarget(embeddedInput);
      pushTarget(getAdjacentPopupControl(current));
      pushTarget(isCompactPopupOption(current) ? current : null);

      if (
        current.matches('label, button, li, [role="checkbox"], [role="radio"], [role="option"]') ||
        current.querySelector('input[type="checkbox"], input[type="radio"]')
      ) {
        pushTarget(current);
      }

      current = current.parentElement;
      depth += 1;
    }

    pushTarget(node);
    return targets;
  }

  function findPopupScope(value) {
    const applyButton = findVisibleButton('Apply');
    if (!applyButton) {
      return null;
    }

    let current = applyButton.parentElement;
    while (current && current !== document.body) {
      const hasMatch = Array.from(current.querySelectorAll('label, button, li, span, p, div')).some(
        (entry) => isVisibleOption(entry) && matchesOptionText(entry, value),
      );

      if (hasMatch) {
        return current;
      }

      current = current.parentElement;
    }

    return applyButton.parentElement;
  }

  function collectPopupOptionCandidates(value, popupScope = findPopupScope(value) ?? document.body) {
    const seen = new Set();
    const matches = [];

    for (const entry of popupScope.querySelectorAll(
      'label, button, li, [role="option"], [role="checkbox"], [role="radio"], span, p, div',
    )) {
      if (!isVisibleOption(entry) || !matchesOptionText(entry, value)) {
        continue;
      }

      if (seen.has(entry)) {
        continue;
      }

      seen.add(entry);
      matches.push(entry);
    }

    return matches;
  }

  function findMerlinPopup(triggerButton) {
    const controlsId = triggerButton.getAttribute('aria-controls');
    if (controlsId) {
      const controlled = document.getElementById(controlsId);
      if (controlled && isVisibleOption(controlled)) {
        return controlled;
      }
    }

    const wrapper = getMerlinSelectWrapper(triggerButton);
    if (wrapper) {
      const directPopup = Array.from(wrapper.querySelectorAll('[role="listbox"], [role="dialog"], ul')).find(
        (candidate) => !triggerButton.contains(candidate) && isVisibleOption(candidate),
      );
      if (directPopup) {
        return directPopup;
      }

      const wrapperSearchInput = Array.from(wrapper.querySelectorAll('input')).find(
        (input) => input.type !== 'hidden' && !triggerButton.contains(input) && isVisibleOption(input),
      );
      if (wrapperSearchInput) {
        let current = wrapperSearchInput.parentElement;
        while (current && current !== wrapper) {
          if (current.parentElement === wrapper) {
            return current;
          }
          current = current.parentElement;
        }
        return wrapperSearchInput.parentElement ?? wrapper;
      }

      const fallbackChild = Array.from(wrapper.children).find(
        (child) => !child.contains(triggerButton) && child.tagName !== 'INPUT' && isVisibleOption(child),
      );
      if (fallbackChild) {
        return fallbackChild;
      }
    }

    const globalPopup = Array.from(
      document.querySelectorAll('[role="listbox"], [role="dialog"], [id$="-multi-dropdown-options"]'),
    ).find((candidate) => !isIgnoredExtensionNode(candidate) && isVisibleOption(candidate));
    if (globalPopup) {
      return globalPopup;
    }

    const floatingSearch = Array.from(document.querySelectorAll('input[placeholder*="Search" i]')).find(
      (input) => !isIgnoredExtensionNode(input) && isVisibleOption(input),
    );
    if (floatingSearch) {
      let best = null;
      let current = floatingSearch.parentElement;
      while (current && current !== document.body && !current.contains(triggerButton)) {
        const rect = current.getBoundingClientRect();
        if (rect.height > 80 && rect.width > 120 && rect.width < 700 && rect.height < 700) {
          best = current;
        }
        current = current.parentElement;
      }
      if (best) {
        return best;
      }
    }

    return null;
  }

  async function waitForMerlinPopup(triggerButton, timeoutMs = 600) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const popup = findMerlinPopup(triggerButton);
      if (popup) {
        return popup;
      }
      await delay(50);
    }
    return findMerlinPopup(triggerButton);
  }

  function findBestMatchingOptionInPopup(popup, triggerButton, searchInput, targetValue) {
    const candidates = [];

    for (const entry of popup.querySelectorAll('[role="option"], li, label, button, [data-value], p, span, div')) {
      if (
        entry === triggerButton ||
        entry === searchInput ||
        triggerButton.contains(entry) ||
        entry.contains(triggerButton) ||
        (searchInput && entry.contains(searchInput)) ||
        !isVisibleOption(entry)
      ) {
        continue;
      }

      const rank = matchOptionRank(entry.textContent ?? '', targetValue);
      if (rank === 0) {
        continue;
      }

      const isSemantic = entry.matches('[role="option"], li, label, button, [data-value]');
      const rect = entry.getBoundingClientRect();
      const area = rect.width * rect.height;
      candidates.push({ entry, rank, isSemantic, depth: entry.querySelectorAll('*').length, area });
    }

    candidates.sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      if (a.isSemantic !== b.isSemantic) return a.isSemantic ? -1 : 1;
      if (a.depth !== b.depth) return a.depth - b.depth;
      return a.area - b.area;
    });

    return candidates[0]?.entry ?? null;
  }

  function findPopupSearchInput(popup) {
    return (
      Array.from(popup.querySelectorAll('input')).find(
        (input) =>
          !['hidden', 'checkbox', 'radio', 'button', 'submit'].includes((input.type ?? 'text').toLowerCase()) &&
          isVisibleOption(input),
      ) ?? null
    );
  }

  function findPopupConfirmButton(popup) {
    for (const label of ['Apply', 'Done', 'Confirm', 'Save']) {
      const btn = findVisibleButton(label, popup);
      if (btn) {
        return btn;
      }
    }
    return findVisibleButton('Apply', document) ?? null;
  }

  async function pickMerlinMultiDialogOption(triggerButton, value) {
    const targets = value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    if (targets.length === 0) {
      return false;
    }

    triggerButton.scrollIntoView({ block: 'center', inline: 'nearest' });
    triggerElementClick(triggerButton);
    const popup = await waitForMerlinPopup(triggerButton);
    if (!popup) {
      return false;
    }

    let pickedAny = false;
    for (const target of targets) {
      const searchInput = findPopupSearchInput(popup);
      if (searchInput) {
        searchInput.focus();
        setNativeValue(searchInput, target);
        await delay(180);
      }

      const optionNode = findBestMatchingOptionInPopup(popup, triggerButton, searchInput, target);
      if (optionNode) {
        const checkbox =
          optionNode.matches('input[type="checkbox"], [role="checkbox"]')
            ? optionNode
            : optionNode.querySelector('input[type="checkbox"], [role="checkbox"]') ??
              optionNode.closest('label, li, [role="option"]')?.querySelector('input[type="checkbox"], [role="checkbox"]');

        if (checkbox) {
          const alreadyChecked =
            (checkbox instanceof HTMLInputElement && checkbox.checked) || checkbox.getAttribute('aria-checked') === 'true';
          if (!alreadyChecked) {
            const clickNode = optionNode.closest('label') ?? (isVisibleOption(checkbox) ? checkbox : optionNode);
            clickNode.scrollIntoView({ block: 'nearest' });
            triggerElementClick(clickNode);
            await delay(100);
          }
          pickedAny = true;
        } else {
          optionNode.scrollIntoView({ block: 'nearest' });
          triggerElementClick(optionNode);
          await delay(100);
          pickedAny = true;
        }
      }

      if (searchInput && targets.length > 1) {
        setNativeValue(searchInput, '');
        await delay(80);
      }
    }

    const confirmButton = findPopupConfirmButton(popup);
    if (confirmButton) {
      triggerElementClick(confirmButton);
      await delay(180);
    } else if (triggerButton.getAttribute('aria-expanded') === 'true') {
      triggerElementClick(triggerButton);
      await delay(120);
    }

    return pickedAny || Boolean(readFieldValue(triggerButton));
  }

  async function pickMerlinSelectOption(triggerButton, value, hiddenInput) {
    if (triggerButton.getAttribute('aria-haspopup') === 'dialog') {
      return pickMerlinMultiDialogOption(triggerButton, value);
    }

    triggerButton.scrollIntoView({ block: 'center', inline: 'nearest' });
    triggerElementClick(triggerButton);
    const popup = await waitForMerlinPopup(triggerButton);
    if (!popup) {
      return false;
    }

    const searchInput = findPopupSearchInput(popup);
    if (searchInput) {
      searchInput.focus();
      setNativeValue(searchInput, value);
      await delay(180);
    }

    let optionNode = findBestMatchingOptionInPopup(popup, triggerButton, searchInput, value);
    if (!optionNode && searchInput) {
      setNativeValue(searchInput, '');
      await delay(150);
      optionNode = findBestMatchingOptionInPopup(popup, triggerButton, searchInput, value);
    }

    if (!optionNode) {
      if (triggerButton.getAttribute('aria-expanded') === 'true') {
        triggerElementClick(triggerButton);
        await delay(80);
      }
      return false;
    }

    optionNode.scrollIntoView({ block: 'nearest' });
    triggerElementClick(optionNode);
    await delay(120);

    const confirmButton = findPopupConfirmButton(popup);
    if (confirmButton) {
      triggerElementClick(confirmButton);
      await delay(150);
    }

    const afterValue = readFieldValue(hiddenInput ?? triggerButton);
    return Boolean(afterValue);
  }

  async function pickSelectLikeOption(node, value) {
    const clickTarget = node.closest('[role="combobox"]') ?? node.parentElement ?? node;

    triggerElementClick(clickTarget);
    node.focus();
    await delay(150);

    const popupScope = findPopupScope(value) ?? document.body;
    const directMatch = Array.from(
      popupScope.querySelectorAll('[role="option"], li, button, [data-value], [aria-selected]'),
    ).find((entry) => isVisibleOption(entry) && entry.textContent?.trim() === value);

    if (directMatch) {
      triggerElementClick(directMatch);
      const applyButton = findVisibleButton('Apply');
      if (applyButton) {
        await delay(50);
        triggerElementClick(applyButton);
      }
      await delay(100);
      if (normalizeText(readFieldValue(node)) === normalizeText(value)) {
        return true;
      }

      triggerElementClick(clickTarget);
      node.focus();
      await delay(150);
    }

    const popupCandidates = collectPopupOptionCandidates(value, popupScope);
    if (popupCandidates.length === 0) {
      return false;
    }

    for (const popupCandidate of popupCandidates) {
      for (const interactionTarget of collectPopupInteractionTargets(popupCandidate)) {
        triggerElementClick(interactionTarget);
        await delay(150);

        const applyButton = findVisibleButton('Apply');
        if (applyButton) {
          triggerElementClick(applyButton);
          await delay(250);
        }

        if (normalizeText(readFieldValue(node)) === normalizeText(value)) {
          return true;
        }

        triggerElementClick(clickTarget);
        node.focus();
        await delay(150);
      }
    }

    return false;
  }

  function isSizeRowSelector(selector) {
    return (
      selector.startsWith('SIZE:') ||
      /^#product-\d+-.*(?:%3A|:)/.test(selector)
    );
  }

  function orderFieldsForAutofill(fields) {
    const sizeSelectorFields = [];
    const standardFields = [];
    const sizeRowFields = [];

    for (const field of fields) {
      if (field.selector.includes('-sizes') || field.selector === '#product-0-sizes') {
        sizeSelectorFields.push(field);
      } else if (isSizeRowSelector(field.selector)) {
        sizeRowFields.push(field);
      } else {
        standardFields.push(field);
      }
    }

    return [...standardFields, ...sizeSelectorFields, ...sizeRowFields];
  }

  async function waitForSizeRowsIfNeeded(pendingSizeRowFields) {
    if (pendingSizeRowFields.length === 0) {
      return;
    }

    const deadline = Date.now() + 900;
    while (Date.now() < deadline) {
      if (pendingSizeRowFields.some((field) => Boolean(resolveNodeFromSelector(field.selector)))) {
        return;
      }
      await delay(60);
    }
  }

  function collectCandidateFields(root = document) {
    const editableNodes = Array.from(root.querySelectorAll(EDITABLE_FIELD_SELECTOR));

    if (isFlipkartPage() && root === document) {
      const targetQuery =
        '.rti--input, input[name="color_code"], input[name="fabric"], input[name="keywords"], input[name="key_features"], [aria-labelledby="color_code"] input, [aria-labelledby="fabric"] input, [aria-labelledby="keywords"] input, [aria-labelledby="key_features"] input';
      const rtiInputs = Array.from(new Set(document.querySelectorAll(targetQuery)));
      console.log(
        '[nitin-ecom] Flipkart pills summary:',
        rtiInputs.map((input) => ({
          name: input.getAttribute('name'),
          id: input.id || '',
          disabled: Boolean(input.disabled),
          captureOk: isCaptureEditableNode(input),
          label: getFlipkartAttributeLabel(input),
          value: readFlipkartFieldValue(input),
        })),
      );
    }

    const seen = new Set();
    const fields = [];

    for (const node of editableNodes) {
      if (!isCaptureEditableNode(node)) {
        continue;
      }

      const selector = getStableSelector(node);
      if (!selector || seen.has(selector)) {
        continue;
      }

      const value = readFieldValue(node);
      if (isFlipkartPage() && node instanceof Element && node.closest('.rti--container')) {
        const container = node.closest('.rti--container');
        console.log('[nitin-ecom] Pills inspect:', {
          selector,
          value,
          containerHtml: container?.outerHTML?.slice(0, 300),
          wrapperHtml: node.closest('[class*="AttributeItemFormElementWrapper"]')?.outerHTML?.slice(0, 400),
        });
      }
      if (!value && !isTickControl(node)) {
        continue;
      }

      seen.add(selector);
      fields.push({
        selector,
        value,
        type:
          node instanceof HTMLInputElement
            ? node.type
            : node.getAttribute('role') ?? node.tagName.toLowerCase(),
      });
    }

    return fields;
  }

  function isStepOneActive() {
    return document.getElementById('step-product_images_and_details')?.getAttribute('aria-selected') === 'true';
  }

  function isStepTwoActive() {
    return (
      document.getElementById('step-shipping_and_price')?.getAttribute('aria-selected') === 'true' ||
      Boolean(document.getElementById('government_required_details-0-content'))
    );
  }

  function hasUploadedFrontImage() {
    const frontGroup = document.querySelector('[role="group"][aria-label="Front Image"]');
    if (!frontGroup) {
      return true;
    }

    if (frontGroup.querySelector('[data-has-value="true"]')) {
      return true;
    }

    const fileInput = frontGroup.querySelector('input[type="file"]');
    if (fileInput instanceof HTMLInputElement && fileInput.files && fileInput.files.length > 0) {
      return true;
    }

    const step2Tab = document.getElementById('step-shipping_and_price');
    if (step2Tab instanceof HTMLButtonElement && !step2Tab.disabled) {
      return true;
    }

    return false;
  }

  async function waitForStepTwo(timeoutMs = 3000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (isStepTwoActive()) {
        await delay(150);
        return true;
      }
      await delay(80);
    }
    return isStepTwoActive();
  }

  function isPopoverOpen(popup) {
    if (!popup || typeof popup.matches !== 'function') {
      return false;
    }
    try {
      return Boolean(popup.matches(':popover-open'));
    } catch {
      return false;
    }
  }

  async function openFlipkartPopover(triggerButton, popup) {
    if (!popup) {
      return false;
    }

    if (isPopoverOpen(popup)) {
      return true;
    }

    triggerButton.scrollIntoView({ block: 'center', inline: 'nearest' });
    await delay(40);
    triggerElementClick(triggerButton);
    await delay(100);
    if (!isPopoverOpen(popup) && typeof popup.showPopover === 'function') {
      try {
        popup.showPopover();
        await delay(80);
      } catch {
        // Ignore if popover API throws when element is detached or already open
      }
    }

    return isPopoverOpen(popup) || isVisibleOption(popup);
  }

  async function closeFlipkartPopover(triggerButton, popup) {
    if (!popup) {
      return;
    }

    if (typeof popup.hidePopover === 'function') {
      try {
        if (isPopoverOpen(popup)) {
          popup.hidePopover();
          await delay(40);
        }
      } catch {
        // Ignore and fallback below
      }
    }

    if (isPopoverOpen(popup)) {
      triggerElementClick(triggerButton);
      await delay(40);
    }

    if (triggerButton?.getAttribute('aria-expanded') === 'true') {
      const escInit = { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true };
      popup.dispatchEvent(new KeyboardEvent('keydown', escInit));
      triggerButton.dispatchEvent(new KeyboardEvent('keydown', escInit));
      await delay(40);
    }
  }

  function clickFlipkartOptionInput(inputNode) {
    const rowContainer = inputNode.closest('[data-checkmark-position], [data-checkbox-position], li');
    const rowLabel =
      rowContainer?.querySelector('label') ??
      inputNode.closest('label') ??
      (inputNode.id
        ? inputNode
            .closest('[popover], [role="radiogroup"], ul')
            ?.querySelector(`label[for="${CSS.escape(inputNode.id)}"]`)
        : null);

    const scrollTarget = rowContainer ?? rowLabel ?? inputNode.parentElement ?? inputNode;
    scrollTarget.scrollIntoView({ block: 'nearest' });

    const hasDuplicateId = Boolean(inputNode.id && document.querySelectorAll(`#${CSS.escape(inputNode.id)}`).length > 1);
    if (!hasDuplicateId && rowLabel instanceof HTMLElement) {
      triggerElementClick(rowLabel);
      if (!inputNode.checked) {
        triggerElementClick(inputNode);
      }
      return;
    }

    triggerElementClick(inputNode);
  }

  function findBestFlipkartRadio(popup, targetValue) {
    const radios = Array.from(popup.querySelectorAll('input[type="radio"]')).filter((radio) => radio.value !== '');
    let bestRadio = null;
    let bestRank = Number.POSITIVE_INFINITY;

    for (const radio of radios) {
      const candidates = [
        radio.getAttribute('data-label') ?? '',
        getFlipkartOptionLabelText(radio),
        radio.value,
      ].filter(Boolean);

      for (const candidate of candidates) {
        const rank = matchOptionRank(candidate, targetValue);
        if (rank > 0 && rank < bestRank) {
          bestRank = rank;
          bestRadio = radio;
        }
      }
    }

    return bestRadio;
  }

  async function applyFlipkartSingleSelect(triggerButton, targetValue) {
    const currentValue = readFlipkartFieldValue(triggerButton);
    if (currentValue) {
      const rank = matchOptionRank(currentValue, targetValue);
      if (rank > 0 && rank <= 3) {
        return 'unchanged';
      }
    }

    const popup = getFlipkartPopover(triggerButton);
    if (!popup) {
      return 'failed';
    }

    await openFlipkartPopover(triggerButton, popup);
    const bestRadio = findBestFlipkartRadio(popup, targetValue);
    if (!bestRadio) {
      await closeFlipkartPopover(triggerButton, popup);
      return 'failed';
    }

    if (bestRadio.checked) {
      await closeFlipkartPopover(triggerButton, popup);
      return 'unchanged';
    }

    clickFlipkartOptionInput(bestRadio);
    await delay(110);
    await closeFlipkartPopover(triggerButton, popup);
    return 'filled';
  }

  async function applyFlipkartMultiSelect(triggerButton, targetValue) {
    const targets = String(targetValue)
      .split(',')
      .map((entry) => normalizeText(entry))
      .filter(Boolean);

    if (targets.length === 0) {
      return 'unchanged';
    }

    const popup = getFlipkartPopover(triggerButton);
    if (!popup) {
      return 'failed';
    }

    await openFlipkartPopover(triggerButton, popup);
    const checkboxes = Array.from(popup.querySelectorAll('input[type="checkbox"]')).filter(
      (box) => !box.id.endsWith('-select_all'),
    );

    let changed = false;
    let alreadyChecked = 0;
    for (const target of targets) {
      let bestBox = null;
      let bestRank = Number.POSITIVE_INFINITY;

      for (const box of checkboxes) {
        const candidates = [box.getAttribute('value') ?? '', getFlipkartOptionLabelText(box)].filter(Boolean);
        for (const candidate of candidates) {
          const rank = matchOptionRank(candidate, target);
          if (rank > 0 && rank < bestRank) {
            bestRank = rank;
            bestBox = box;
          }
        }
      }

      if (bestBox) {
        if (!bestBox.checked) {
          clickFlipkartOptionInput(bestBox);
          changed = true;
          await delay(70);
        } else {
          alreadyChecked += 1;
        }
      }
    }

    await closeFlipkartPopover(triggerButton, popup);
    if (changed) {
      return 'filled';
    }
    return alreadyChecked > 0 ? 'unchanged' : 'failed';
  }

  async function applyFlipkartPillsInput(inputNode, targetValue) {
    const pillsContainer = inputNode.closest('.rti--container');
    if (!pillsContainer) {
      return null;
    }

    const targets = String(targetValue)
      .split(',')
      .map((entry) => normalizeText(entry))
      .filter(Boolean);

    if (targets.length === 0) {
      return 'unchanged';
    }

    const existing = new Set(getFlipkartTagTexts(pillsContainer, inputNode).map((tag) => tag.toLowerCase()));
    let changed = false;
    let addedCount = 0;

    pillsContainer.scrollIntoView({ block: 'center', inline: 'nearest' });
    await delay(40);
    if (pillsContainer instanceof HTMLElement) {
      pillsContainer.click();
    }
    inputNode.click();
    inputNode.focus();
    await delay(40);

    for (const target of targets) {
      if (existing.has(target.toLowerCase())) {
        continue;
      }

      const beforeCount = getFlipkartTagTexts(pillsContainer, inputNode).length;
      inputNode.focus();

      let inserted = false;
      try {
        document.execCommand('selectAll', false);
        inserted = document.execCommand('insertText', false, target);
      } catch {
        inserted = false;
      }

      if (!inserted || normalizeText(inputNode.value) !== target) {
        setNativeValue(inputNode, target);
      }

      await delay(70);

      const enterInit = {
        key: 'Enter',
        code: 'Enter',
        keyCode: 13,
        charCode: 13,
        which: 13,
        bubbles: true,
        cancelable: true,
      };
      inputNode.dispatchEvent(new KeyboardEvent('keydown', enterInit));
      inputNode.dispatchEvent(new KeyboardEvent('keypress', enterInit));
      inputNode.dispatchEvent(new KeyboardEvent('keyup', enterInit));
      await delay(80);

      if (getFlipkartTagTexts(pillsContainer, inputNode).length <= beforeCount && normalizeText(inputNode.value) !== '') {
        const commaInit = {
          key: ',',
          code: 'Comma',
          keyCode: 188,
          charCode: 44,
          which: 188,
          bubbles: true,
          cancelable: true,
        };
        inputNode.dispatchEvent(new KeyboardEvent('keydown', commaInit));
        inputNode.dispatchEvent(new KeyboardEvent('keypress', commaInit));
        inputNode.dispatchEvent(new KeyboardEvent('keyup', commaInit));
        await delay(70);
      }

      if (getFlipkartTagTexts(pillsContainer, inputNode).length <= beforeCount && normalizeText(inputNode.value) !== '') {
        setNativeValue(inputNode, `${target},`);
        await delay(70);
      }

      if (getFlipkartTagTexts(pillsContainer, inputNode).length <= beforeCount && normalizeText(inputNode.value) !== '') {
        inputNode.dispatchEvent(new FocusEvent('focusout', { bubbles: true, cancelable: true }));
        inputNode.dispatchEvent(new FocusEvent('blur', { bubbles: false }));
        await delay(60);
        inputNode.focus();
      }

      if (getFlipkartTagTexts(pillsContainer, inputNode).length > beforeCount) {
        addedCount += 1;
        changed = true;
      } else if (normalizeText(inputNode.value) !== '') {
        changed = true;
      }

      existing.add(target.toLowerCase());
    }

    if (changed) {
      return 'filled';
    }
    return addedCount === 0 && targets.every((t) => existing.has(t.toLowerCase())) ? 'unchanged' : 'failed';
  }

  async function applyFlipkartFieldValue(node, targetValue) {
    if (node instanceof Element && node.matches('button[data-testid="trigger-single-select"]')) {
      return applyFlipkartSingleSelect(node, targetValue);
    }

    if (node instanceof Element && node.matches('button[data-testid="trigger-multi-select"]')) {
      return applyFlipkartMultiSelect(node, targetValue);
    }

    if (node instanceof HTMLInputElement && node.closest('.rti--container')) {
      return applyFlipkartPillsInput(node, targetValue);
    }

    return null;
  }

  function dismissOpenFlipkartPopovers() {
    try {
      document.querySelectorAll('[popover]:popover-open').forEach((popover) => {
        if (typeof popover.hidePopover === 'function') {
          try {
            popover.hidePopover();
          } catch {
            // Ignore errors on detached popovers
          }
        }
      });
    } catch {
      // Ignore on browsers without :popover-open support (e.g. Chrome 109 / Windows 7)
    }
    const escInit = { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true };
    document.dispatchEvent(new KeyboardEvent('keydown', escInit));
  }

  function getFlipkartFormTabs() {
    const tabSelectors = [
      { suffix: 'tab_selling_info', labelMatch: 'price, stock and shipping' },
      { suffix: 'tab_product_info', labelMatch: 'product description' },
      { suffix: 'tab_optional_product_info', labelMatch: 'additional description' },
    ];
    const allTabs = Array.from(document.querySelectorAll('[role="tab"]')).filter(
      (tab) => tab.getAttribute('aria-disabled') !== 'true' && !tab.disabled,
    );

    const prioritized = [];
    for (const spec of tabSelectors) {
      const found =
        allTabs.find((tab) => {
          const testId = tab.getAttribute('data-testid') ?? '';
          const id = tab.id ?? '';
          return testId.endsWith(`-tabitem-${spec.suffix}`) || id.endsWith(`-tabitem-${spec.suffix}`);
        }) ??
        allTabs.find((tab) => normalizeText(tab.textContent ?? '').toLowerCase().includes(spec.labelMatch));
      if (found && !prioritized.includes(found)) {
        prioritized.push(found);
      }
    }
    return prioritized;
  }

  async function activateFlipkartTab(tabButton, timeoutMs = 3500) {
    if (!tabButton) {
      return false;
    }

    dismissOpenFlipkartPopovers();
    if (document.activeElement instanceof HTMLElement && document.activeElement !== tabButton) {
      document.activeElement.blur();
      await delay(100);
    }

    if (tabButton.getAttribute('aria-selected') === 'true') {
      await delay(120);
      return true;
    }

    tabButton.scrollIntoView({ block: 'center', inline: 'nearest' });
    await delay(80);
    triggerElementClick(tabButton);

    const testId = tabButton.getAttribute('data-testid') ?? '';
    const idAttr = tabButton.id ?? '';
    const controlsId = tabButton.getAttribute('aria-controls') ?? '';
    const panelTestId = testId ? testId.replace('-tabitem-', '-tabpanel-') : '';
    const deadline = Date.now() + timeoutMs;
    let retryStep = 0;

    while (Date.now() < deadline) {
      const elapsed = timeoutMs - (deadline - Date.now());
      if (tabButton.getAttribute('aria-selected') !== 'true' && retryStep === 0 && elapsed > 400) {
        retryStep = 1;
        dismissOpenFlipkartPopovers();
        tabButton.scrollIntoView({ block: 'center', inline: 'nearest' });
        await delay(50);
        const innerTarget = tabButton.querySelector('[class*="Title"]') ?? tabButton;
        triggerElementClick(innerTarget);
        tabButton.click();
      } else if (tabButton.getAttribute('aria-selected') !== 'true' && retryStep === 1 && elapsed > 1200) {
        retryStep = 2;
        const activeTab = document.querySelector('[role="tab"][aria-selected="true"]');
        const allTabs = Array.from(document.querySelectorAll('[role="tab"]'));
        const activeIdx = allTabs.indexOf(activeTab);
        const targetIdx = allTabs.indexOf(tabButton);
        if (activeTab instanceof HTMLElement && activeIdx >= 0 && targetIdx > activeIdx) {
          activeTab.focus();
          for (let step = activeIdx; step < targetIdx; step += 1) {
            activeTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39, which: 39, bubbles: true, cancelable: true }));
          }
        }
        tabButton.focus();
        tabButton.click();
      }

      if (tabButton.getAttribute('aria-selected') === 'true') {
        const panel =
          (controlsId ? document.getElementById(controlsId) : null) ||
          (panelTestId ? document.querySelector(`[data-testid="${CSS.escape(panelTestId)}"]`) : null) ||
          (idAttr ? document.getElementById(idAttr.replace('-tabitem-', '-tabpanel-')) : null);
        const innerHidden = panel?.querySelector('[class*="TabPanelWrapper"][hidden]');
        const hasRenderedControls = Boolean(
          panel?.querySelector('[class*="EditAttributeItemWrapper"], input, textarea, button[data-testid^="trigger-"]'),
        );
        if (
          !panel ||
          (panel.getAttribute('aria-hidden') !== 'true' &&
            !panel.hasAttribute('hidden') &&
            !innerHidden &&
            hasRenderedControls)
        ) {
          await delay(320);
          return true;
        }
      }
      await delay(60);
    }

    return tabButton.getAttribute('aria-selected') === 'true';
  }

  async function applyCapturedFields(fields, stopSignal, allowStepAdvance = true) {
    let filled = 0;
    let skipped = 0;
    let unchanged = 0;
    const failedNames = [];
    const missingFields = [];
    const formatFieldName = (selector) => selector.replace(/^FK_(?:LABEL|SELECT):/, '').split('||')[0];
    const orderedFields = orderFieldsForAutofill(fields);
    const pendingSizeRowFields = orderedFields.filter((field) => isSizeRowSelector(field.selector));

    for (const field of orderedFields) {
      if (stopSignal()) {
        return { filled, skipped: skipped + missingFields.length, unchanged, failedNames, missedNames: missingFields.map((f) => formatFieldName(f.selector)), stopped: true };
      }

      const node = resolveNodeFromSelector(field.selector);
      if (!node) {
        missingFields.push(field);
        continue;
      }

      if (isFlipkartPage()) {
        try {
          const fkStatus = await applyFlipkartFieldValue(node, field.value);
          if (fkStatus === 'filled') {
            filled += 1;
            continue;
          }
          if (fkStatus === 'unchanged' || fkStatus === 'skipped') {
            skipped += 1;
            unchanged += 1;
            continue;
          }
          if (fkStatus === 'failed') {
            skipped += 1;
            failedNames.push(formatFieldName(field.selector));
            continue;
          }
        } catch {
          skipped += 1;
          failedNames.push(formatFieldName(field.selector));
          continue;
        }
      }

      const merlinButton = getMerlinTriggerButton(node);
      if (merlinButton) {
        const currentValue = readFieldValue(node);
        if (normalizeText(currentValue).toLowerCase() === normalizeText(field.value).toLowerCase()) {
          skipped += 1;
          continue;
        }

        if (await pickMerlinSelectOption(merlinButton, field.value, getMerlinHiddenInput(node))) {
          filled += 1;
          if (merlinButton.id.endsWith('-sizes') || field.selector.includes('-sizes')) {
            await waitForSizeRowsIfNeeded(pendingSizeRowFields);
          }
        } else {
          skipped += 1;
        }
        continue;
      }

      if (isTickControl(node)) {
        const desired = field.value === 'true';
        const isRadio =
          (node instanceof HTMLInputElement && node.type === 'radio') ||
          (node instanceof Element && node.getAttribute('role') === 'radio');
        const currentlyChecked = isControlChecked(node);

        // Radio buttons switch when the 'true' option in the same group is clicked;
        // clicking a radio cannot uncheck itself in HTML/ARIA.
        if (isRadio && !desired) {
          skipped += 1;
          unchanged += 1;
          continue;
        }

        if (currentlyChecked !== desired) {
          const rect = node.getBoundingClientRect();
          const clickTarget = rect.width > 0 && rect.height > 0 ? node : node.closest('label') ?? node;
          triggerElementClick(clickTarget);
          if (node.id.includes('prefill') || node.id.includes('copy')) {
            await delay(100);
          }
          filled += 1;
        } else {
          skipped += 1;
          unchanged += 1;
        }
        continue;
      }

      const currentValue = readFieldValue(node);
      if (currentValue === field.value) {
        skipped += 1;
        unchanged += 1;
        continue;
      }

      if (node instanceof HTMLInputElement && isSelectLikeInput(node)) {
        if (await pickSelectLikeOption(node, field.value)) {
          filled += 1;
        } else {
          skipped += 1;
        }
        continue;
      }

      if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) {
        node.focus();
        setNativeValue(node, field.value);
        filled += 1;
        continue;
      }

      if (node instanceof HTMLSelectElement) {
        const option = Array.from(node.options).find(
          (entry) => entry.value === field.value || entry.textContent?.trim() === field.value,
        );
        if (option) {
          const descriptor = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
          if (descriptor?.set) {
            descriptor.set.call(node, option.value);
          } else {
            node.value = option.value;
          }
          node.dispatchEvent(new Event('change', { bubbles: true }));
          filled += 1;
        } else {
          skipped += 1;
        }
        continue;
      }

      if (node instanceof HTMLElement && (node.getAttribute('role') === 'combobox' || node.isContentEditable)) {
        if (node.isContentEditable) {
          node.click();
          node.focus();
          node.textContent = field.value;
          node.dispatchEvent(new Event('input', { bubbles: true }));
          node.dispatchEvent(new Event('change', { bubbles: true }));
          filled += 1;
        } else {
          if (await pickSelectLikeOption(node, field.value)) {
            filled += 1;
          } else {
            skipped += 1;
          }
        }
        continue;
      }

      skipped += 1;
    }

    if (allowStepAdvance && !stopSignal() && isFlipkartPage() && missingFields.length > 0) {
      let remainingFields = [...missingFields];
      const formTabs = getFlipkartFormTabs();
      const tabTrace = [`Current tab (${filled} filled, ${remainingFields.length} left for other tabs)`];

      for (const tabButton of formTabs) {
        const tabName = normalizeText(tabButton.textContent ?? '').split('(')[0].trim() || 'Tab';
        if (stopSignal()) {
          break;
        }
        if (remainingFields.length === 0) {
          tabTrace.push(`${tabName}: 0 left`);
          continue;
        }
        if (tabButton.getAttribute('aria-selected') === 'true') {
          tabTrace.push(`${tabName}: already active`);
          continue;
        }

        if (await activateFlipkartTab(tabButton)) {
          const nextRoundMissing = [];
          const presentOnTab = [];
          for (const candidate of remainingFields) {
            if (resolveNodeFromSelector(candidate.selector)) {
              presentOnTab.push(candidate);
            } else {
              nextRoundMissing.push(candidate);
            }
          }

          if (presentOnTab.length > 0) {
            const tabResult = await applyCapturedFields(presentOnTab, stopSignal, false);
            filled += tabResult.filled;
            skipped += tabResult.skipped;
            unchanged += tabResult.unchanged ?? 0;
            if (Array.isArray(tabResult.failedNames)) {
              failedNames.push(...tabResult.failedNames);
            }
            tabTrace.push(`${tabName}: ${tabResult.filled} filled, ${tabResult.skipped} skipped`);
            if (tabResult.stopped) {
              return {
                filled,
                skipped: skipped + nextRoundMissing.length,
                unchanged,
                failedNames,
                missedNames: nextRoundMissing.map((f) => formatFieldName(f.selector)),
                tabTrace,
                stopped: true,
              };
            }
          } else {
            tabTrace.push(`${tabName}: 0 matched`);
          }

          remainingFields = nextRoundMissing;
        } else {
          tabTrace.push(`${tabName}: switch failed`);
          toast(`Could not switch to Flipkart tab: ${tabName}`);
        }
      }

      const missedNames = remainingFields.map((entry) => formatFieldName(entry.selector));
      const allProblemNames = [...failedNames, ...missedNames];
      if (allProblemNames.length === 0) {
        toast(`Flipkart Autofill finished (${filled} filled, ${unchanged} unchanged).`);
      } else {
        console.log('[nitin-ecom] Flipkart skipped/unmatched details:', { failedNames, missedNames, tabTrace });
        toast(`Autofill: ${filled} filled. Issues (${allProblemNames.length}): ${allProblemNames.slice(0, 4).join(', ')}`);
      }

      return {
        filled,
        skipped: skipped + remainingFields.length,
        unchanged,
        failedNames,
        missedNames,
        tabTrace,
        stopped: false,
      };
    }

    if (allowStepAdvance && !stopSignal() && isFlipkartPage()) {
      const tabTrace = [`Current tab only (${filled} filled, ${skipped} skipped)`];
      toast(`Flipkart Autofill finished on current tab (${filled} filled, ${skipped} skipped).`);
      return {
        filled,
        skipped: skipped + missingFields.length,
        unchanged,
        failedNames,
        missedNames: missingFields.map((entry) => formatFieldName(entry.selector)),
        tabTrace,
        stopped: false,
      };
    }

    if (allowStepAdvance && !stopSignal() && isStepOneActive()) {
      const nextButton = findVisibleButton('Next');
      if (nextButton && hasUploadedFrontImage()) {
        await delay(150);
        triggerElementClick(nextButton);
        if (await waitForStepTwo()) {
          if (missingFields.length > 0) {
            const step2Result = await applyCapturedFields(missingFields, stopSignal, false);
            return {
              filled: filled + step2Result.filled,
              skipped: skipped + step2Result.skipped,
              stopped: step2Result.stopped,
            };
          }
          return { filled, skipped, stopped: false };
        }
        toast('Could not advance to Step 2. Check any missing required Step 1 fields.');
      } else if (!hasUploadedFrontImage() && missingFields.length > 0) {
        toast('Step 1 filled. Upload Front Image, then click Next to fill Step 2.');
      }
    }

    return {
      filled,
      skipped: skipped + missingFields.length,
      unchanged,
      failedNames,
      missedNames: missingFields.map((entry) => formatFieldName(entry.selector)),
      stopped: false,
    };
  }

  // ---------- index.ts ----------
  const EXTENSION_NAME = '@nitin_ecom';

  let captureProfileId = null;
  let stopAutofillRequested = false;
  let statsBarNode = null;
  let statsBarCountNode = null;
  let statsBarModeNode = null;
  let statsBarObserver = null;
  let statsBarRefreshFrameId = null;
  let darkModeStyleNode = null;
  let shortcutHelpNode = null;
  let orderAccepterTimerId = null;
  let acceptedOrderCount = 0;
  let acceptedOrderLimit = 0;
  let orderAccepterDeadline = 0;

  function toast(message) {
    const node = document.createElement('div');
    node.className = 'nitin-ecom-toast';
    node.textContent = message;
    document.body.appendChild(node);
    window.setTimeout(() => node.remove(), 2600);
  }

  function clearCaptureMode() {
    captureProfileId = null;
    document.querySelectorAll('.nitin-ecom-capture-outline').forEach((node) => node.classList.remove('nitin-ecom-capture-outline'));
    document.removeEventListener('mouseover', handleCaptureHover, true);
    document.removeEventListener('mouseout', handleCaptureOut, true);
    document.removeEventListener('click', handleCaptureClick, true);
  }

  function getCaptureOutlineTarget(target) {
    if (isFlipkartPage() && target instanceof Element && target.classList.contains('rti--input')) {
      return target.closest('.rti--container') || target;
    }
    return target;
  }

  function handleCaptureHover(event) {
    const target = resolveCaptureControl(event.target);
    if (!target) {
      return;
    }
    const outlineTarget = getCaptureOutlineTarget(target);
    document.querySelectorAll('.nitin-ecom-capture-outline').forEach((node) => {
      if (node !== outlineTarget) node.classList.remove('nitin-ecom-capture-outline');
    });
    outlineTarget.classList.add('nitin-ecom-capture-outline');
  }

  function handleCaptureOut(event) {
    const target = resolveCaptureControl(event.target);
    if (!target) {
      return;
    }
    getCaptureOutlineTarget(target).classList.remove('nitin-ecom-capture-outline');
  }

  async function handleCaptureClick(event) {
    const target = resolveCaptureControl(event.target);
    if (!target || !captureProfileId) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    const selector = getStableSelector(target);
    if (!selector) {
      toast('Could not generate a stable selector for this field.');
      return;
    }

    const value = readFieldValue(target);
    const pillsContainer = target instanceof Element ? target.closest('.rti--container') : null;
    if (isFlipkartPage()) {
      console.log('[nitin-ecom] Manual capture:', {
        clickedTag: event.target instanceof Element ? event.target.tagName : '',
        resolvedTag: target.tagName,
        resolvedName: target.getAttribute('name') || '',
        selector,
        value,
        containerHtml: pillsContainer?.outerHTML?.slice(0, 400) ?? '',
        wrapperHtml: getFlipkartAttributeWrapper(target)?.outerHTML?.slice(0, 500) ?? '',
      });
    }

    const merlinButton = getMerlinTriggerButton(target);
    const isFlipkartSelect =
      isFlipkartPage() &&
      target instanceof Element &&
      (target.matches('button[data-testid="trigger-single-select"]') || target.matches('button[data-testid="trigger-multi-select"]'));

    await chrome.runtime.sendMessage({
      type: 'UPSERT_CAPTURED_FIELD',
      platform: isFlipkartPage() ? 'flipkart' : 'meesho',
      profileId: captureProfileId,
      field: {
        selector,
        value: value ?? '',
        type:
          merlinButton || isFlipkartSelect
            ? 'select'
            : target instanceof HTMLInputElement
              ? target.type
              : target.getAttribute('role') ?? target.tagName.toLowerCase(),
      },
    });

    toast(
      isTickControl(target)
        ? `Captured ${selector}: ${value === 'true' ? 'Ticked' : 'Unticked'}`
        : value
          ? `Captured ${selector}: ${String(value).slice(0, 40)}`
          : `Captured ${selector} (empty — no tags detected)`,
    );
    await chrome.runtime.sendMessage({ type: 'CAPTURE_COMPLETED' });
    clearCaptureMode();
  }

  function startCapture(profileId) {
    captureProfileId = profileId;
    document.addEventListener('mouseover', handleCaptureHover, true);
    document.addEventListener('mouseout', handleCaptureOut, true);
    document.addEventListener('click', handleCaptureClick, true);
    toast('Capture mode active. Click a field to save it.');
  }

  function stopStatsBarObserver() {
    statsBarObserver?.disconnect();
    statsBarObserver = null;
    if (statsBarRefreshFrameId !== null) {
      window.cancelAnimationFrame(statsBarRefreshFrameId);
      statsBarRefreshFrameId = null;
    }
  }

  function getActiveStepLabel() {
    const activeTab = document.querySelector('[role="tab"][aria-selected="true"]');
    if (!activeTab) {
      return '';
    }
    const label = activeTab.querySelector('span, p')?.textContent?.trim() ?? '';
    if (activeTab.id === 'step-product_images_and_details') return 'Step 1';
    if (activeTab.id === 'step-shipping_and_price') return 'Step 2';
    if (activeTab.id === 'step-variants') return 'Step 3';

    if (isFlipkartPage()) {
      const testId = activeTab.getAttribute('data-testid') ?? '';
      if (testId.includes('tab_product_images')) return 'Images';
      if (testId.includes('tab_selling_info')) return 'Selling Info';
      if (testId.includes('tab_product_info')) return 'Description';
      if (testId.includes('tab_optional_product_info')) return 'Additional';
      if (testId.includes('tab_variants')) return 'Variants';
    }

    return label;
  }

  function refreshStatsBar() {
    statsBarRefreshFrameId = null;

    if (!statsBarNode || !statsBarCountNode || !statsBarModeNode) {
      return;
    }

    const baseMode = isFlipkartPage()
      ? window.location.hash.toLowerCase().includes('editlistings')
        ? 'Flipkart Edit'
        : 'Flipkart Add'
      : window.location.pathname.includes('/edit')
        ? 'Edit mode'
        : 'Add mode';
    const stepLabel = getActiveStepLabel();
    statsBarCountNode.textContent = `${countEditableFields()} editable fields detected`;
    statsBarModeNode.textContent = stepLabel ? `${baseMode} · ${stepLabel}` : baseMode;
  }

  function scheduleStatsBarRefresh() {
    if (!statsBarNode || statsBarRefreshFrameId !== null) {
      return;
    }

    statsBarRefreshFrameId = window.requestAnimationFrame(refreshStatsBar);
  }

  function renderStatsBar(enabled) {
    stopStatsBarObserver();
    statsBarNode?.remove();
    statsBarNode = null;
    statsBarCountNode = null;
    statsBarModeNode = null;

    if (!enabled) {
      return;
    }

    statsBarNode = document.createElement('div');
    statsBarNode.className = 'nitin-ecom-stats-bar';
    const brandNode = document.createElement('span');
    brandNode.textContent = EXTENSION_NAME;
    statsBarCountNode = document.createElement('span');
    statsBarModeNode = document.createElement('span');
    statsBarNode.append(brandNode, statsBarCountNode, statsBarModeNode);
    document.body.prepend(statsBarNode);

    refreshStatsBar();
    statsBarObserver = new MutationObserver(() => scheduleStatsBarRefresh());
    statsBarObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }

  function setDarkMode(enabled) {
    darkModeStyleNode?.remove();
    darkModeStyleNode = null;

    if (!enabled) {
      return;
    }

    darkModeStyleNode = document.createElement('style');
    darkModeStyleNode.textContent = `
    html {
      color-scheme: dark;
    }
    body {
      filter: saturate(0.92) brightness(0.92);
    }
  `;
    document.head.appendChild(darkModeStyleNode);
  }

  function openProfitCalculator() {
    const existing = document.getElementById('nitin-ecom-profit-calculator');
    if (existing) {
      existing.remove();
      return;
    }

    const panel = document.createElement('div');
    panel.id = 'nitin-ecom-profit-calculator';
    panel.className = 'nitin-ecom-overlay-panel';
    panel.innerHTML = `
    <h3>Profit Calculator</h3>
    <label>Sale Price<input id="nitin-ecom-sale-price" type="number" min="0" /></label>
    <label>Cost Price<input id="nitin-ecom-cost-price" type="number" min="0" /></label>
    <label>Shipping<input id="nitin-ecom-shipping-price" type="number" min="0" value="0" /></label>
    <div id="nitin-ecom-profit-result">Net profit will appear here.</div>
    <div class="nitin-ecom-overlay-actions">
      <button id="nitin-ecom-profit-run">Calculate</button>
      <button id="nitin-ecom-profit-close">Close</button>
    </div>
  `;
    document.body.appendChild(panel);

    panel.querySelector('#nitin-ecom-profit-run')?.addEventListener('click', () => {
      const sale = Number.parseFloat(panel.querySelector('#nitin-ecom-sale-price')?.value ?? '0');
      const cost = Number.parseFloat(panel.querySelector('#nitin-ecom-cost-price')?.value ?? '0');
      const shipping = Number.parseFloat(panel.querySelector('#nitin-ecom-shipping-price')?.value ?? '0');
      const profit = sale - cost - shipping;
      const result = panel.querySelector('#nitin-ecom-profit-result');
      if (result) {
        result.textContent = `Estimated profit: ₹${profit.toFixed(2)}`;
      }
    });

    panel.querySelector('#nitin-ecom-profit-close')?.addEventListener('click', () => panel.remove());
  }

  function openAutoOrderAccepter() {
    const existing = document.getElementById('nitin-ecom-order-accepter');
    if (existing) {
      if (orderAccepterTimerId) {
        window.clearInterval(orderAccepterTimerId);
        orderAccepterTimerId = null;
      }
      existing.remove();
      return;
    }

    const panel = document.createElement('div');
    panel.id = 'nitin-ecom-order-accepter';
    panel.className = 'nitin-ecom-overlay-panel';
    panel.innerHTML = `
    <h3>Auto Order Accepter</h3>
    <label>Max orders<input id="nitin-ecom-max-orders" type="number" min="1" value="5" /></label>
    <label>Interval (sec)<input id="nitin-ecom-order-interval" type="number" min="2" value="6" /></label>
    <label>Session (min)<input id="nitin-ecom-order-session" type="number" min="1" value="15" /></label>
    <div id="nitin-ecom-order-result">Open a pending orders page, then start.</div>
    <div class="nitin-ecom-overlay-actions">
      <button id="nitin-ecom-order-start">Start</button>
      <button id="nitin-ecom-order-stop">Stop</button>
      <button id="nitin-ecom-order-close">Close</button>
    </div>
  `;
    document.body.appendChild(panel);

    const resultNode = panel.querySelector('#nitin-ecom-order-result');
    const setOrderResult = (message) => {
      if (resultNode) {
        resultNode.textContent = message;
      }
    };
    const clearOrderSession = () => {
      if (orderAccepterTimerId) {
        window.clearInterval(orderAccepterTimerId);
        orderAccepterTimerId = null;
      }
    };
    const stopOrderSession = (message) => {
      clearOrderSession();
      setOrderResult(message);
    };
    const findAcceptButtons = () =>
      Array.from(document.querySelectorAll('button')).filter(
        (button) => /accept/i.test(button.textContent ?? '') && button.offsetParent !== null && !button.disabled,
      );
    const runOrderTick = () => {
      if (Date.now() >= orderAccepterDeadline) {
        stopOrderSession(`Session finished. Accepted ${acceptedOrderCount} order(s).`);
        return;
      }

      if (acceptedOrderCount >= acceptedOrderLimit) {
        stopOrderSession(`Order limit reached. Accepted ${acceptedOrderCount} order(s).`);
        return;
      }

      const nextButton = findAcceptButtons()[0];
      if (!nextButton) {
        setOrderResult(`Watching pending orders. Accepted ${acceptedOrderCount}/${acceptedOrderLimit} so far.`);
        return;
      }

      nextButton.click();
      acceptedOrderCount += 1;
      setOrderResult(`Accepted ${acceptedOrderCount}/${acceptedOrderLimit} orders in this session.`);

      if (acceptedOrderCount >= acceptedOrderLimit) {
        stopOrderSession(`Order limit reached. Accepted ${acceptedOrderCount} order(s).`);
      }
    };

    panel.querySelector('#nitin-ecom-order-start')?.addEventListener('click', () => {
      if (!/\/orders(\/|$)/.test(window.location.pathname)) {
        setOrderResult('Open a Meesho orders page before starting auto acceptance.');
        return;
      }

      const maxOrders = Number.parseInt(panel.querySelector('#nitin-ecom-max-orders')?.value ?? '5', 10);
      const intervalSeconds = Number.parseInt(panel.querySelector('#nitin-ecom-order-interval')?.value ?? '6', 10);
      const sessionMinutes = Number.parseInt(panel.querySelector('#nitin-ecom-order-session')?.value ?? '15', 10);

      acceptedOrderCount = 0;
      acceptedOrderLimit = Math.max(1, maxOrders);
      orderAccepterDeadline = Date.now() + Math.max(1, sessionMinutes) * 60 * 1000;

      clearOrderSession();
      runOrderTick();
      if (acceptedOrderCount < acceptedOrderLimit) {
        orderAccepterTimerId = window.setInterval(runOrderTick, Math.max(2, intervalSeconds) * 1000);
      }
    });

    panel.querySelector('#nitin-ecom-order-stop')?.addEventListener('click', () => {
      stopOrderSession(`Session stopped. Accepted ${acceptedOrderCount} order(s).`);
    });
    panel.querySelector('#nitin-ecom-order-close')?.addEventListener('click', () => {
      clearOrderSession();
      panel.remove();
    });
  }

  function openShortcutHelp() {
    shortcutHelpNode?.remove();
    shortcutHelpNode = document.createElement('div');
    shortcutHelpNode.className = 'nitin-ecom-overlay-panel';
    shortcutHelpNode.innerHTML = `
    <h3>Keyboard Shortcuts</h3>
      <div class="nitin-ecom-shortcut-list">
      <div class="nitin-ecom-shortcut-item"><span>Profit Calculator</span><kbd>Ctrl+Shift+K</kbd></div>
      <div class="nitin-ecom-shortcut-item"><span>Toggle Dark Mode</span><kbd>Ctrl+Shift+D</kbd></div>
      <div class="nitin-ecom-shortcut-item"><span>Shortcut Help</span><kbd>Ctrl+Shift+H</kbd></div>
      <div class="nitin-ecom-shortcut-item"><span>Close Overlay</span><kbd>Esc</kbd></div>
    </div>
    <div class="nitin-ecom-overlay-actions">
      <button id="nitin-ecom-shortcut-close">Close</button>
    </div>
  `;
    document.body.appendChild(shortcutHelpNode);
    shortcutHelpNode.querySelector('#nitin-ecom-shortcut-close')?.addEventListener('click', () => shortcutHelpNode?.remove());
  }

  async function isLicenseActive() {
    try {
      const response = await chrome.runtime.sendMessage({ type: 'VERIFY_LICENSE' });
      return Boolean(response?.valid);
    } catch {
      return false;
    }
  }

  async function applyPersistedPageTools() {
    if (!(await isLicenseActive())) {
      return;
    }

    const result = await chrome.storage.local.get({
      themeMode: false,
      statsBarEnabled: true,
    });

    setDarkMode(Boolean(result.themeMode));
    renderStatsBar(Boolean(result.statsBarEnabled));
  }

  async function saveCapturedFields(profileId, fields, platform = isFlipkartPage() ? 'flipkart' : 'meesho') {
    for (const field of fields) {
      await chrome.runtime.sendMessage({
        type: 'UPSERT_CAPTURED_FIELD',
        platform,
        profileId,
        field,
      });
    }
  }

  async function runAutoCaptureFlipkart(profileId) {
    const seenSelectors = new Set();
    const collected = [];
    const originalTab = document.querySelector('[role="tab"][aria-selected="true"]');
    const getTabShortName = (tabButton) => {
      const testId = tabButton?.getAttribute('data-testid') ?? '';
      return testId.includes('selling_info')
        ? 'Price'
        : testId.includes('optional_product_info')
          ? 'Optional'
          : 'Desc';
    };

    const currentFields = collectCandidateFields();
    for (const field of currentFields) {
      if (!seenSelectors.has(field.selector)) {
        seenSelectors.add(field.selector);
        collected.push(field);
      }
    }

    const tabs = getFlipkartFormTabs();
    const tabSummaries = [];
    for (const tabButton of tabs) {
      const shortName = getTabShortName(tabButton);
      if (tabButton === originalTab) {
        tabSummaries.push(`${shortName}:${currentFields.length}`);
        continue;
      }
      if (await activateFlipkartTab(tabButton)) {
        const tabFields = collectCandidateFields();
        for (const field of tabFields) {
          if (!seenSelectors.has(field.selector)) {
            seenSelectors.add(field.selector);
            collected.push(field);
          }
        }
        tabSummaries.push(`${shortName}:${tabFields.length}`);
      } else {
        tabSummaries.push(`Missed:${normalizeText(tabButton.textContent ?? '').slice(0, 12)}`);
      }
    }

    if (originalTab instanceof HTMLElement && originalTab.getAttribute('aria-selected') !== 'true') {
      await activateFlipkartTab(originalTab);
    }

    await saveCapturedFields(profileId, collected, 'flipkart');
    console.log('[nitin-ecom] AutoCapture summary:', { total: collected.length, tabSummaries });
    toast(`Captured ${collected.length} field(s) (${tabSummaries.join(', ')})`);
    return collected.length;
  }

  async function runAutoCapture(profileId) {
    if (isFlipkartPage()) {
      return runAutoCaptureFlipkart(profileId);
    }

    const step1Fields = collectCandidateFields();
    await saveCapturedFields(profileId, step1Fields, 'meesho');
    let totalCount = step1Fields.length;

    if (isStepOneActive()) {
      if (hasUploadedFrontImage()) {
        const nextButton = findVisibleButton('Next');
        if (nextButton) {
          await delay(120);
          triggerElementClick(nextButton);
          if (await waitForStepTwo()) {
            const step2Fields = collectCandidateFields();
            await saveCapturedFields(profileId, step2Fields);
            totalCount += step2Fields.length;
          } else {
            toast('Captured Step 1 fields. Could not advance to Step 2 — check required Step 1 fields.');
          }
        }
      } else {
        toast('Captured Step 1 fields. Upload Front Image and click Next to capture Step 2.');
      }
    }

    return totalCount;
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    void (async () => {
      if (message.action === 'PING_CONTENT') {
        sendResponse({ ready: true });
        return;
      }

      if (message.action !== 'STOP_CAPTURE' && message.action !== 'STOP_AUTOFILL') {
        if (!(await isLicenseActive())) {
          sendResponse({ success: false, error: 'Extension is not activated on this PC.' });
          return;
        }
      }

      switch (message.action) {
        case 'START_CAPTURE':
          startCapture(message.profileId);
          sendResponse({ success: true });
          break;
        case 'STOP_CAPTURE':
          clearCaptureMode();
          sendResponse({ success: true });
          break;
        case 'AUTO_CAPTURE': {
          const count = await runAutoCapture(message.profileId);
          sendResponse({ success: true, count });
          break;
        }
        case 'AUTOFILL': {
          stopAutofillRequested = false;
          const result = await applyCapturedFields(message.data.fields, () => stopAutofillRequested);
          sendResponse({ success: true, ...result });
          break;
        }
        case 'STOP_AUTOFILL':
          stopAutofillRequested = true;
          sendResponse({ success: true });
          break;
        case 'TOGGLE_DARK_MODE':
          setDarkMode(message.enabled);
          sendResponse({ success: true });
          break;
        case 'TOGGLE_STATS_BAR':
          renderStatsBar(message.enabled);
          sendResponse({ success: true });
          break;
        case 'OPEN_PROFIT_CALCULATOR':
          openProfitCalculator();
          sendResponse({ success: true });
          break;
        case 'OPEN_AUTO_ORDER_ACCEPTER':
          openAutoOrderAccepter();
          sendResponse({ success: true });
          break;
        case 'OPEN_SHORTCUT_HELP':
          openShortcutHelp();
          sendResponse({ success: true });
          break;
        default:
          sendResponse({ success: false });
      }
    })();

    return true;
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      document.getElementById('nitin-ecom-profit-calculator')?.remove();
      document.getElementById('nitin-ecom-order-accepter')?.remove();
      shortcutHelpNode?.remove();
    }
  });

  void applyPersistedPageTools();
})();
