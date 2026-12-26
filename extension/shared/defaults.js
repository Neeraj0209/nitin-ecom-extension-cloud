import { DEFAULT_FIELD_GROUPS, PLATFORMS } from './contracts.js';

const MERLIN_KEY_ALIASES = {
  multipack: ['pack_of', 'multipack'],
};

function buildSelectorForKey(key) {
  const keys = MERLIN_KEY_ALIASES[key] ?? [key];
  const selectors = [];
  for (const k of keys) {
    selectors.push(`#product-0-${k}`);
    selectors.push(`[name="${k}"]`);
  }
  return selectors.join(', ');
}

const defaultSelectorByKey = new Map(
  DEFAULT_FIELD_GROUPS.flatMap((group) => group.fields.map((field) => [field.key, buildSelectorForKey(field.key)])),
);

const FLIPKART_SELECTOR_BY_KEY = new Map([
  ['listing_status', 'FK_SELECT:listing_status_0_value||FK_LABEL:Listing Status'],
  ['fulfilment_by', 'FK_SELECT:service_profile_0_value||FK_LABEL:Fullfilment by'],
  ['procurement_type', 'FK_SELECT:procurement_type_0_value||FK_LABEL:Procurement type'],
  ['procurement_sla', 'FK_LABEL:Procurement SLA'],
  ['shipping_provider', 'FK_SELECT:shipping_provider_0_value||FK_LABEL:Shipping provider'],
  ['min_order_qty', 'FK_SELECT:minimum_order_quantity_0_value||FK_LABEL:Minimum Order Quantity (MinOQ)'],
  ['pkg_length', 'FK_LABEL:Length'],
  ['pkg_breadth', 'FK_LABEL:Breadth'],
  ['pkg_height', 'FK_LABEL:Height'],
  ['pkg_weight', 'FK_LABEL:Weight'],
  ['hsn', 'FK_LABEL:HSN'],
  ['tax_code', 'FK_SELECT:tax_code_0_value||FK_LABEL:Tax Code'],
  ['country_of_origin', 'FK_SELECT:country_of_origin_0_value||FK_LABEL:Country Of Origin'],
]);

const packerMirrorKeys = [
  ['manufacturer_name', 'packer_name'],
  ['manufacturer_address', 'packer_address'],
  ['manufacturer_pincode', 'packer_pincode'],
];

const COMBINED_DETAIL_GROUPS = [
  {
    sourceKeys: ['manufacturer_name', 'manufacturer_address', 'manufacturer_pincode'],
    meeshoSelector: '#product-0-manufacturer_details, [name="manufacturer_details"]',
    flipkartSelector: 'FK_LABEL:Manufacturer Details',
  },
  {
    sourceKeys: ['packer_name', 'packer_address', 'packer_pincode'],
    meeshoSelector: '#product-0-packer_details, [name="packer_details"]',
    flipkartSelector: 'FK_LABEL:Packer Details',
  },
  {
    sourceKeys: ['importer_name', 'importer_address', 'importer_pincode'],
    meeshoSelector: '#product-0-importer_details, [name="importer_details"]',
    flipkartSelector: 'FK_LABEL:Importer Details',
  },
];

function resolveDefaultValues(defaults) {
  const resolved = { ...defaults };

  if (defaults.__packerSameAsMfr) {
    for (const [manufacturerKey, packerKey] of packerMirrorKeys) {
      const manufacturerValue = defaults[manufacturerKey];
      if (typeof manufacturerValue === 'string' && manufacturerValue.trim()) {
        resolved[packerKey] = manufacturerValue;
      }
    }
  }

  return resolved;
}

function isSelectorCovered(seenSelectors, selectorString) {
  if (seenSelectors.has(selectorString)) {
    return true;
  }

  if (selectorString.includes('||')) {
    return selectorString
      .split('||')
      .map((part) => part.trim())
      .some((part) => seenSelectors.has(part));
  }

  return selectorString
    .split(',')
    .map((part) => part.trim())
    .some((part) => seenSelectors.has(part));
}

export function mergeDefaultsIntoProfile(profile, defaults, platform = PLATFORMS.meesho) {
  const seenSelectors = new Set(profile.fields.map((field) => field.selector));
  const fields = [...profile.fields];
  const resolved = resolveDefaultValues(defaults);
  const combinedSourceKeys = new Set(COMBINED_DETAIL_GROUPS.flatMap((group) => group.sourceKeys));
  const selectorMap = platform === PLATFORMS.flipkart ? FLIPKART_SELECTOR_BY_KEY : defaultSelectorByKey;

  for (const group of COMBINED_DETAIL_GROUPS) {
    const combinedValue = group.sourceKeys
      .map((key) => (typeof resolved[key] === 'string' ? resolved[key].trim() : ''))
      .filter(Boolean)
      .join(', ');

    const selector = platform === PLATFORMS.flipkart ? group.flipkartSelector : group.meeshoSelector;
    if (!combinedValue || isSelectorCovered(seenSelectors, selector)) {
      continue;
    }

    fields.push({
      selector,
      value: combinedValue,
      type: 'textarea',
    });
    seenSelectors.add(selector);
  }

  for (const [key, value] of Object.entries(resolved)) {
    if (!value || key === '__packerSameAsMfr' || typeof value !== 'string' || combinedSourceKeys.has(key)) {
      continue;
    }

    const selector = selectorMap.get(key);
    if (!selector || isSelectorCovered(seenSelectors, selector)) {
      continue;
    }

    fields.push({
      selector,
      value,
      type: 'text',
    });
    seenSelectors.add(selector);
  }

  return {
    ...profile,
    fields,
  };
}
