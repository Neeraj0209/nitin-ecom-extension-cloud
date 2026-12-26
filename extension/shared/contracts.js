import { EXTENSION_VERSION, PRODUCT_CODE } from './product.js';

export { EXTENSION_VERSION, PRODUCT_CODE };

export const SUPPORT_PAGE_URL = '';
export const PRIVACY_POLICY_URL = '';
export const TERMS_OF_SERVICE_URL = '';
export const REFUND_POLICY_URL = '';

export const PLATFORMS = {
  meesho: 'meesho',
  flipkart: 'flipkart',
};

export const STORAGE_KEYS = {
  profiles: 'profiles',
  defaults: 'defaults',
  lastSelectedProfileId: 'lastSelectedProfileId',
  flipkartProfiles: 'flipkartProfiles',
  flipkartDefaults: 'flipkartDefaults',
  flipkartLastSelectedProfileId: 'flipkartLastSelectedProfileId',
  selectedPlatform: 'selectedPlatform',
  lastTab: 'lastTab',
  themeMode: 'themeMode',
  statsBarEnabled: 'statsBarEnabled',
  orderAccepterEnabled: 'orderAccepterEnabled',
  licenseInstallId: 'licenseInstallId',
  licenseRecord: 'licenseRecord',
  lastSourceTabId: 'lastSourceTabId',
};

export const DEFAULT_FIELD_GROUPS = [
  {
    label: 'Product Constants',
    fields: [
      { key: 'supplier_gst_percent', label: 'GST %', placeholder: 'e.g. 5', type: 'text' },
      { key: 'hsn_code', label: 'HSN Code', placeholder: 'e.g. 61113000', type: 'text' },
      { key: 'product_weight_in_gms', label: 'Net Weight (gms)', placeholder: 'e.g. 200', type: 'number' },
      { key: 'country_of_origin', label: 'Country of Origin', placeholder: 'India', type: 'text' },
      { key: 'brand', label: 'Brand', placeholder: 'Your brand name', type: 'text' },
      { key: 'multipack', label: 'Net Quantity', placeholder: 'e.g. 1', type: 'text' },
    ],
  },
  {
    label: 'Manufacturer Details',
    fields: [
      { key: 'manufacturer_name', label: 'Name', placeholder: 'Manufacturer name', type: 'text' },
      { key: 'manufacturer_address', label: 'Address', placeholder: 'Address', type: 'text' },
      { key: 'manufacturer_pincode', label: 'Pincode', placeholder: 'Pincode', type: 'text' },
    ],
  },
  {
    label: 'Packer Details',
    fields: [
      { key: 'packer_name', label: 'Name', placeholder: 'Packer name', type: 'text' },
      { key: 'packer_address', label: 'Address', placeholder: 'Address', type: 'text' },
      { key: 'packer_pincode', label: 'Pincode', placeholder: 'Pincode', type: 'text' },
    ],
  },
  {
    label: 'Importer Details',
    fields: [
      { key: 'importer_name', label: 'Name', placeholder: 'Importer name', type: 'text' },
      { key: 'importer_address', label: 'Address', placeholder: 'Address', type: 'text' },
      { key: 'importer_pincode', label: 'Pincode', placeholder: 'Pincode', type: 'text' },
    ],
  },
];

export const FLIPKART_DEFAULT_FIELD_GROUPS = [
  {
    label: 'Listing & Shipping',
    fields: [
      { key: 'listing_status', label: 'Listing Status', placeholder: 'e.g. Active', type: 'text' },
      { key: 'fulfilment_by', label: 'Fullfilment by', placeholder: 'e.g. Seller', type: 'text' },
      { key: 'procurement_type', label: 'Procurement type', placeholder: 'e.g. instock', type: 'text' },
      { key: 'procurement_sla', label: 'Procurement SLA (Days)', placeholder: 'e.g. 2', type: 'number' },
      { key: 'shipping_provider', label: 'Shipping provider', placeholder: 'e.g. Flipkart', type: 'text' },
      { key: 'min_order_qty', label: 'Min Order Qty (MinOQ)', placeholder: 'e.g. 1', type: 'text' },
    ],
  },
  {
    label: 'Package Details',
    fields: [
      { key: 'pkg_length', label: 'Length (cm)', placeholder: 'e.g. 20', type: 'number' },
      { key: 'pkg_breadth', label: 'Breadth (cm)', placeholder: 'e.g. 15', type: 'number' },
      { key: 'pkg_height', label: 'Height (cm)', placeholder: 'e.g. 5', type: 'number' },
      { key: 'pkg_weight', label: 'Weight (kg)', placeholder: 'e.g. 0.2', type: 'number' },
    ],
  },
  {
    label: 'Tax & Origin',
    fields: [
      { key: 'hsn', label: 'HSN', placeholder: 'e.g. 61159500', type: 'text' },
      { key: 'tax_code', label: 'Tax Code', placeholder: 'e.g. GST_5', type: 'text' },
      { key: 'country_of_origin', label: 'Country Of Origin', placeholder: 'India', type: 'text' },
    ],
  },
  {
    label: 'Manufacturer Details',
    fields: [
      { key: 'manufacturer_name', label: 'Name', placeholder: 'Manufacturer name', type: 'text' },
      { key: 'manufacturer_address', label: 'Address', placeholder: 'Address', type: 'text' },
      { key: 'manufacturer_pincode', label: 'Pincode', placeholder: 'Pincode', type: 'text' },
    ],
  },
  {
    label: 'Packer Details',
    fields: [
      { key: 'packer_name', label: 'Name', placeholder: 'Packer name', type: 'text' },
      { key: 'packer_address', label: 'Address', placeholder: 'Address', type: 'text' },
      { key: 'packer_pincode', label: 'Pincode', placeholder: 'Pincode', type: 'text' },
    ],
  },
  {
    label: 'Importer Details',
    fields: [
      { key: 'importer_name', label: 'Name', placeholder: 'Importer name', type: 'text' },
      { key: 'importer_address', label: 'Address', placeholder: 'Address', type: 'text' },
      { key: 'importer_pincode', label: 'Pincode', placeholder: 'Pincode', type: 'text' },
    ],
  },
];

export const SUPPORTED_ROUTE_REGEX = /\/panel\/v3\/new\/cataloging\/[^/]+\/catalogs\/single\/(add|edit)/;
export const FLIPKART_ROUTE_REGEX = /^#dashboard\/(addListings|editListings|listings)/i;
