import { Eye, Pencil, Plus, Printer, Search, Trash2, X } from 'lucide-react'
import { useEffect, useState, type ReactNode, type FormEvent, type HTMLInputTypeAttribute } from 'react'
import { api } from '../api'

type Props = {
  title: string
  columns: string[]
  rows: (string | ReactNode)[][]
  selectOptions?: Record<string, string[]>
  inputTypes?: Record<string, HTMLInputTypeAttribute>
  inputHints?: Record<string, string>
  inputExamples?: Record<string, string>
  formOnlyColumns?: string[]
  autoGenerateOnAdd?: Record<string, () => string>
  hiddenOnAdd?: string[]
  disabledOnEdit?: string[]
  readOnly?: boolean
  statusOnly?: boolean
  allowDelete?: boolean
}

type TableRecord = { id: number; values: string[]; created_at?: string }
type TableSort = 'newest' | 'oldest' | 'largest' | 'smallest'
type PurchaseProduct = { id: number; values: string[] }
type PurchaseVendor = { id: number; values: string[] }
type PurchaseLine = { productId: string; product: string; sku: string; unit: string; purchaseUnit: string; customPurchaseUnit: boolean; quantityPerPurchaseUnit: string; quantity: string; unitPrice: string; custom: boolean; newInventoryItem: boolean; reorderLevel: string; lengthPerRoll: string; lengthUnit: string; searchText: string }
type StoredPurchaseLine = { productId: number | null; product: string; sku: string; unit: string; quantity: number; unitPrice: number; purchaseUnit?: string; purchaseQuantity?: number; purchaseUnitPrice?: number; quantityPerPurchaseUnit?: number; custom?: boolean; newInventoryItem?: boolean; reorderLevel?: number; lengthPerRoll?: number; lengthUnit?: string }
type InventoryMaterial = { id: number; values: string[] }
type ProductMaterialLine = { materialId: string; material: string; unit: string; quantity: string; unitCost: string; custom: boolean }
type StoredProductMaterial = { materialId: number | null; material: string; unit: string; quantity: number; unitCost: number; custom?: boolean }

const commonPurchaseUnits = ['bag', 'bucket', 'bottle', 'box', 'can', 'carton', 'case', 'drum', 'pack', 'piece', 'roll', 'sack']
const isCommonPurchaseUnit = (unit: string) => commonPurchaseUnits.includes(unit.trim().toLowerCase())
const blankPurchaseLine = (): PurchaseLine => ({ productId: '', product: '', sku: '', unit: '', purchaseUnit: '', customPurchaseUnit: false, quantityPerPurchaseUnit: '1', quantity: '1', unitPrice: '', custom: false, newInventoryItem: false, reorderLevel: '0', lengthPerRoll: '', lengthUnit: '', searchText: '' })
const blankProductMaterial = (): ProductMaterialLine => ({ materialId: '', material: '', unit: '', quantity: '1', unitCost: '', custom: false })

function escapeHtml(value: unknown) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function isStoredPurchaseLine(line: unknown): line is StoredPurchaseLine {
  return typeof line === 'object' && line !== null
    && 'productId' in line && (typeof line.productId === 'number' || line.productId === null)
    && 'product' in line && typeof line.product === 'string'
    && 'sku' in line && typeof line.sku === 'string'
    && 'unit' in line && typeof line.unit === 'string'
    && 'quantity' in line && typeof line.quantity === 'number'
    && 'unitPrice' in line && typeof line.unitPrice === 'number'
    && (!('purchaseUnit' in line) || typeof line.purchaseUnit === 'string')
    && (!('purchaseQuantity' in line) || typeof line.purchaseQuantity === 'number')
    && (!('purchaseUnitPrice' in line) || typeof line.purchaseUnitPrice === 'number')
    && (!('quantityPerPurchaseUnit' in line) || typeof line.quantityPerPurchaseUnit === 'number')
    && (!('custom' in line) || typeof line.custom === 'boolean')
    && (!('newInventoryItem' in line) || typeof line.newInventoryItem === 'boolean')
    && (!('reorderLevel' in line) || typeof line.reorderLevel === 'number')
    && (!('lengthPerRoll' in line) || typeof line.lengthPerRoll === 'number')
    && (!('lengthUnit' in line) || typeof line.lengthUnit === 'string')
}

function parsePurchaseLines(value?: string): PurchaseLine[] | null {
  if (!value) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  } catch {
    return null
  }
  if (!Array.isArray(parsed)) return null
  if (parsed.some(line => !isStoredPurchaseLine(line))) return null
  return parsed.map(line => ({
    productId: line.productId === null ? '' : String(line.productId),
    product: line.product,
    sku: line.sku,
    unit: line.unit,
    purchaseUnit: line.purchaseUnit ?? line.unit,
    customPurchaseUnit: !isCommonPurchaseUnit(line.purchaseUnit ?? line.unit) && (line.purchaseUnit ?? line.unit).toLowerCase() !== line.unit.toLowerCase(),
    quantityPerPurchaseUnit: String(line.quantityPerPurchaseUnit ?? 1),
    quantity: String(line.purchaseQuantity ?? line.quantity),
    unitPrice: String(line.purchaseUnitPrice ?? line.unitPrice),
    custom: line.custom ?? (line.productId === null),
    newInventoryItem: line.productId === null && (line.newInventoryItem ?? false),
    reorderLevel: String(line.reorderLevel ?? 0),
    lengthPerRoll: line.lengthPerRoll === undefined ? '' : String(line.lengthPerRoll),
    lengthUnit: line.lengthUnit ?? '',
    searchText: line.product,
  }))
}

function purchaseProductsLabel(value?: string) {
  const lines = parsePurchaseLines(value)
  if (lines === null) return 'Product details unavailable'
  return lines.map(line => `${line.product}${line.custom ? ' (company item)' : ''}: ${line.quantity}${line.purchaseUnit ? ` ${line.purchaseUnit}` : ''} @ Rs ${Number(line.unitPrice).toLocaleString()} per ${line.purchaseUnit || 'unit'}`).join('; ') || '—'
}

function isStoredProductMaterial(material: unknown): material is StoredProductMaterial {
  return typeof material === 'object' && material !== null
    && 'materialId' in material && (typeof material.materialId === 'number' || material.materialId === null)
    && 'material' in material && typeof material.material === 'string'
    && 'unit' in material && typeof material.unit === 'string'
    && 'quantity' in material && typeof material.quantity === 'number'
    && 'unitCost' in material && typeof material.unitCost === 'number'
    && (!('custom' in material) || typeof material.custom === 'boolean')
}

function parseProductMaterials(value?: string): ProductMaterialLine[] | null {
  if (!value) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  } catch {
    return null
  }
  if (!Array.isArray(parsed) || parsed.some(material => !isStoredProductMaterial(material))) return null
  return parsed.map(material => ({
    materialId: material.materialId === null ? '' : String(material.materialId),
    material: material.material,
    unit: material.unit,
    quantity: String(material.quantity),
    unitCost: String(material.unitCost),
    custom: material.custom ?? (material.materialId === null),
  }))
}

function productMaterialsLabel(value?: string) {
  const materials = parseProductMaterials(value)
  if (materials === null) return 'Material details unavailable'
  return materials.map(material => `${material.material}${material.custom ? ' (custom)' : ''}: ${material.quantity}${material.unit ? ` ${material.unit}` : ''} @ Rs ${Number(material.unitCost).toLocaleString()} per unit`).join('; ') || '—'
}

const filterColumnsByEntity: Record<string, string[]> = {
  billing: ['Status'],
  products: ['Category', 'Status'],
  payments: ['Method'],
  udharo: ['Aging'],
  customers: ['Opt-in'],
  purchases: ['Status'],
  sales: ['Method', 'Status'],
  inventory: ['Status'],
  expenses: ['Category', 'Paid from'],
  staff: ['Role', 'Shift', 'Status'],
  attendance: ['Status'],
  reports: ['Period', 'Format'],
  import: ['Type', 'Status'],
  backup: ['Type', 'Status'],
  whatsapp: ['Template', 'Status'],
  users: ['Role', 'Status'],
  audit: ['Action', 'Entity'],
}

const rangeColumnByEntity: Record<string, string> = {
  billing: 'Due',
  products: 'Selling price',
  payments: 'Amount',
  udharo: 'Balance',
  customers: 'Baki',
  purchases: 'Amount',
  sales: 'Amount',
  inventory: 'Value',
  expenses: 'Amount',
  vendors: 'To pay',
  partners: 'Investment',
  reports: 'Total',
  import: 'Rows',
  backup: 'Size',
}

const formOptionsByEntity: Record<string, Record<string, string[]>> = {
  billing: { Status: ['Issued', 'Paid', 'Void'] },
  payments: { Method: ['Cash', 'Bank', 'eSewa', 'Khalti'] },
  udharo: { Aging: ['0-7 days', '8-30 days', '31-60 days', '60+ days'] },
  customers: { 'Opt-in': ['Yes', 'No'] },
  purchases: { Status: ['Pending', 'Partial', 'Paid'] },
  sales: { Method: ['Cash', 'Bank', 'eSewa', 'Khalti'], Status: ['Issued', 'Paid', 'Void'] },
  inventory: { Status: ['OK', 'Low stock'] },
  expenses: {
    Category: [
      'Rent',
      'Electricity',
      'Company Lighting',
      'Water',
      'Internet',
      'Telephone & Mobile',
      'Lunch',
      'Meals & Refreshments',
      'Decoration Items',
      'Transport',
      'Fuel',
      'Vehicle Maintenance',
      'Delivery & Courier',
      'Office Supplies',
      'Printing & Stationery',
      'Packaging',
      'Advertising & Marketing',
      'Software & Subscriptions',
      'Maintenance & Repairs',
      'Cleaning & Sanitation',
      'Security',
      'Insurance',
      'Professional Fees',
      'Licenses & Permits',
      'Taxes & Government Fees',
      'Bank Charges',
      'Equipment',
      'Furniture & Fixtures',
      'Training & Development',
      'Travel & Accommodation',
      'Employee Welfare',
      'Staff Salaries & Wages',
      'Medical & Health',
      'Event & Entertainment',
      'Commission',
      'Penalties & Fines',
      'Waste Disposal',
      'Raw Materials',
      'Miscellaneous',
    ],
    'Paid from': ['Cash', 'Bank', 'eSewa', 'Khalti'],
  },
  staff: {
    Role: [
      'Counter',
      'Designer',
      'Website Designer',
      'Website Developer',
      'Software Designer',
      'Software Developer',
      'Software Engineer',
      'UI/UX Designer',
      'Graphic Designer',
      '2D Designer',
      '3D Designer',
      'Motion Designer',
      'Animator',
      'Video Editor',
      'Photo Editor',
      'Videographer',
      'Photographer',
      'Content Creator',
      'Content Writer',
      'Copywriter',
      'Social Media Manager',
      'Digital Marketing Executive',
      'SEO Specialist',
      'Marketing Executive',
      'Sales Executive',
      'Business Development Executive',
      'Customer Service Representative',
      'Call Center Agent',
      'Receptionist',
      'Reception',
      'Front Desk Officer',
      'IT Head',
      'IT Support',
      'System Administrator',
      'Network Administrator',
      'Web Administrator',
      'Field Inspector',
      'Quality Inspector',
      'Site Supervisor',
      'Project Manager',
      'Production Manager',
      'Quality Control',
      'Safety Officer',
      'Welder',
      'Fabricator',
      'CNC Operator',
      'Machinist',
      'Carpenter',
      'Electrician',
      'Plumber',
      'Mason',
      'Painter',
      'HVAC Technician',
      'Technician',
      'Mechanic',
      'Driver',
      'Delivery Person',
      'Storekeeper',
      'Inventory Manager',
      'Purchase Officer',
      'Procurement Officer',
      'Data Entry Operator',
      'Accountant',
      'Finance Officer',
      'HR',
      'HR Manager',
      'Office Administrator',
      'Admin',
      'Operations Manager',
      'Manager',
      'Assistant Manager',
      'Supervisor',
      'Team Lead',
      'Intern',
      'Trainee',
      'Cleaner',
      'Security Guard',
      'Director',
      'CEO',
    ],
    Shift: ['Day', 'Night'],
    Status: ['Active', 'Inactive'],
  },
  attendance: { Status: ['Present', 'Late', 'Checked out', 'Absent'] },
  reports: { Format: ['PDF', 'Excel'] },
  import: { Type: ['Customers', 'Opening stock'], Status: ['Completed', 'Review'] },
  backup: { Type: ['Encrypted full'], Status: ['Completed', 'Restored'] },
  whatsapp: { Template: ['Order ready', 'Payment received'], Status: ['Queued', 'Sent', 'Failed'] },
  users: { Role: ['CEO', 'Counter'], Status: ['Active', 'Inactive'] },
}

const currencyColumns = new Set(['Total business', 'Baki', 'Balance', 'Limit', 'Amount', 'Paid', 'Due', 'Value', 'Cost price', 'Selling price', 'Investment', 'Withdrawal', 'Profit', 'Total', 'To pay', 'Discount'])
const numericSuffixColumns: Record<string, string> = { Share: '%', Size: ' MB', Late: ' min' }

function numericValue(value: ReactNode) {
  const match = String(value).replace(/,/g, '').match(/-?\d+(?:\.\d+)?/)
  if (!match) return null
  const number = Number(match[0])
  return Number.isFinite(number) ? number : null
}

function staffRoles(value: string) {
  return value.split(',').map(role => role.trim()).filter(Boolean)
}

function toggleStaffRole(value: string, role: string) {
  const roles = staffRoles(value)
  return (roles.includes(role) ? roles.filter(selected => selected !== role) : [...roles, role]).join(', ')
}

function formatStaffDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value || '—'
  const date = new Date(`${value}T00:00:00`)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

function inventoryMaterialUnitCost(values: string[]) {
  const quantity = numericValue(values[2])
  const inventoryValue = numericValue(values[3])
  const rollLength = numericValue(values[6] || '')
  const lengthUnit = values[7]?.trim() || ''
  const isRoll = values[1]?.toLowerCase() === 'roll'
  const pricedByLength = isRoll && rollLength !== null && rollLength > 0 && Boolean(lengthUnit)
  const requiresRollLength = isRoll && !pricedByLength
  const costQuantity = requiresRollLength ? null : quantity !== null && pricedByLength ? quantity * rollLength : quantity
  return {
    unit: pricedByLength ? lengthUnit : (values[1] || ''),
    unitCost: costQuantity !== null && costQuantity > 0 && inventoryValue !== null ? inventoryValue / costQuantity : null,
    requiresRollLength,
  }
}

export default function TableScreen({ title, columns, rows, selectOptions, inputTypes, inputHints, inputExamples, formOnlyColumns = [], autoGenerateOnAdd = {}, hiddenOnAdd = [], disabledOnEdit = [], readOnly = false, statusOnly = false, allowDelete = false }: Props) {
  const [records, setRecords] = useState<TableRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const [modal, setModal] = useState<'add' | 'edit' | 'detail' | null>(null)
  const [form, setForm] = useState<string[]>([])
  const [editId, setEditId] = useState<number | null>(null)
  const [detail, setDetail] = useState<string[]>([])
  const [message, setMessage] = useState('')
  const [query, setQuery] = useState('')
  const [roleSearch, setRoleSearch] = useState('')
  const [createdDate, setCreatedDate] = useState('')
  const [minRange, setMinRange] = useState('')
  const [maxRange, setMaxRange] = useState('')
  const [sortBy, setSortBy] = useState<TableSort>('newest')
  const [columnFilters, setColumnFilters] = useState<Record<string, string>>({})
  const [purchaseProducts, setPurchaseProducts] = useState<PurchaseProduct[]>([])
  const [purchaseProductsLoading, setPurchaseProductsLoading] = useState(true)
  const [purchaseVendors, setPurchaseVendors] = useState<PurchaseVendor[]>([])
  const [purchaseLines, setPurchaseLines] = useState<PurchaseLine[]>([])
  const [purchaseSearchIndex, setPurchaseSearchIndex] = useState<number | null>(null)
  const [legacyPurchaseEdit, setLegacyPurchaseEdit] = useState(false)
  const [inventoryMaterials, setInventoryMaterials] = useState<InventoryMaterial[]>([])
  const [inventoryMaterialsLoading, setInventoryMaterialsLoading] = useState(true)
  const [inventoryMaterialsError, setInventoryMaterialsError] = useState('')
  const [productMaterials, setProductMaterials] = useState<ProductMaterialLine[]>([])
  const entityMap: Record<string, string> = {
    'Billing / Invoices': 'billing', 'Payments': 'payments', 'Udharo Credit Ledger': 'udharo', 'Customers': 'customers',
    'Purchases': 'purchases', 'Sales': 'sales', 'Inventory / Stock': 'inventory', 'Expenses': 'expenses', 'Vendors': 'vendors',
    'Partners': 'partners', 'Staff': 'staff', 'Attendance': 'attendance', 'Reports': 'reports', 'Import Data': 'import',
    'Export & Backup': 'backup', 'WhatsApp Centre': 'whatsapp', 'Users & Roles': 'users', 'Audit Log': 'audit',
  }
  const entity = entityMap[title] || title.toLowerCase().replace(/[^a-z]/g, '')
  const isPurchases = entity === 'purchases'
  const isProducts = entity === 'products'
  const isInventory = entity === 'inventory'
  const hasActionColumn = columns.at(-1) === 'Action'
  const displayColumns = hasActionColumn ? columns : [...columns, 'Actions']
  const visibleInputColumns = hasActionColumn ? columns.filter(c => c !== 'Action') : columns
  const inputColumns = [...visibleInputColumns, ...formOnlyColumns.filter(column => !visibleInputColumns.includes(column))]
  const purchaseTotal = purchaseLines.reduce((sum, line) => sum + (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0), 0)
  const purchaseDiscount = Number(form[inputColumns.indexOf('Discount')]) || 0
  const purchaseGrandTotal = Math.max(0, purchaseTotal - purchaseDiscount)
  const purchaseLineDiscounts = Array.from({ length: purchaseLines.length }, () => 0)
  let allocatedPurchaseDiscount = 0
  const discountOrder = purchaseLines
    .map((line, index) => ({ index, gross: (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0) }))
    .sort((left, right) => left.gross - right.gross || left.index - right.index)
  discountOrder.forEach((line, index) => {
    const remainingDiscount = Math.max(0, purchaseDiscount - allocatedPurchaseDiscount)
    const lineDiscount = index === discountOrder.length - 1
      ? remainingDiscount
      : purchaseTotal > 0
        ? Math.min(remainingDiscount, line.gross, Math.round(purchaseDiscount * line.gross / purchaseTotal * 100) / 100)
        : 0
    purchaseLineDiscounts[line.index] = lineDiscount
    allocatedPurchaseDiscount += lineDiscount
  })
  const purchasePaid = Number(form[inputColumns.indexOf('Paid')]) || 0
  const purchaseStatus = purchaseGrandTotal === 0 ? 'Pending' : purchasePaid >= purchaseGrandTotal ? 'Paid' : purchasePaid > 0 ? 'Partial' : 'Pending'
  const productMaterialTotal = Math.round(productMaterials.reduce((sum, line) => sum + (Number(line.quantity) || 0) * (Number(line.unitCost) || 0), 0) * 100) / 100
  const selectableInventoryMaterials = inventoryMaterials.filter(material => Boolean(material.values[0]?.trim()))
  const statusActions: Record<string, { index: number; actions: Record<string, string> }> = {
    orders: { index: 5, actions: { New: 'Mark Design', Design: 'Mark Printing', Printing: 'Mark Ready', Ready: 'Mark Delivered', 'Picked up': 'View', Delivered: 'View', 'On hold': 'Mark Design' } },
    billing: { index: 6, actions: { Issued: 'Mark Paid', Paid: 'View', Void: 'View' } },
    attendance: { index: 3, actions: { Present: 'Check Out', Late: 'Check Out', 'Checked out': 'View', Absent: 'Mark Present' } },
    whatsapp: { index: 2, actions: { Failed: 'Retry', Sent: 'View', Queued: 'View' } },
    import: { index: 4, actions: { Review: 'Complete Import', Completed: 'View' } },
    backup: { index: 3, actions: { Completed: 'Restore', Restored: 'View' } },
  }

  function inputValue(column: string, value: string) {
    if (inputTypes?.[column] === 'number') return numericValue(value)?.toString() || ''
    if (inputTypes?.[column] === 'month' && value) {
      const match = value.match(/^([A-Za-z]{3})\s+(\d{4})$/)
      if (!match) return value
      const month = new Date(`${match[1]} 1, ${match[2]}`)
      return Number.isNaN(month.getTime()) ? '' : `${match[2]}-${String(month.getMonth() + 1).padStart(2, '0')}`
    }
    if (inputTypes?.[column] !== 'date' || !value || /^\d{4}-\d{2}-\d{2}$/.test(value)) return value
    const match = value.match(/^(\d{1,2})\s+([A-Za-z]{3})/)
    if (!match) return ''
    const date = new Date(`${match[2]} ${match[1]}, ${new Date().getFullYear()}`)
    return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10)
  }

  function updateFormValue(index: number, value: string) {
    setError('')
    setForm(current => {
      const next = current.map((currentValue, currentIndex) => currentIndex === index ? value : currentValue)
      if (isInventory && index === inputColumns.indexOf('Unit') && value.toLowerCase() !== 'roll') {
        next[inputColumns.indexOf('Length per roll')] = ''
        next[inputColumns.indexOf('Length unit')] = ''
      }

      return next
    })
  }

  function newForm() {
    return inputColumns.map(column => {
      if (isPurchases && ['Paid', 'Discount'].includes(column)) return '0'
      return autoGenerateOnAdd[column]?.() || ''
    })
  }

  function updatePurchaseVendor(name: string) {
    const vendor = purchaseVendors.find(candidate => candidate.values[0]?.trim().toLowerCase() === name.trim().toLowerCase())
    setError('')
    setForm(current => {
      const next = current.map((currentValue, index) => index === inputColumns.indexOf('Vendor') ? name : currentValue)
      const phoneIndex = inputColumns.indexOf('Vendor phone')
      if (phoneIndex >= 0) next[phoneIndex] = vendor?.values[1] || ''
      return next
    })
  }

  function serializedForm() {
    return form.map((value, i) => {
      const column = inputColumns[i]
      if (isPurchases && column === 'Products') {
        if (purchaseLines.length === 0 && legacyPurchaseEdit) return value
        return JSON.stringify(purchaseLines.map(line => {
          const purchaseQuantity = Number(line.quantity)
          const purchaseUnitPrice = Number(line.unitPrice)
          const quantityPerPurchaseUnit = Number(line.quantityPerPurchaseUnit)
          return ({
            productId: line.newInventoryItem ? null : Number(line.productId),
            product: line.product,
            sku: line.sku,
            unit: line.newInventoryItem ? line.unit.trim().toLowerCase() : line.unit,
            purchaseUnit: line.purchaseUnit.trim().toLowerCase(),
            purchaseQuantity,
            purchaseUnitPrice,
            quantityPerPurchaseUnit,
            quantity: purchaseQuantity * quantityPerPurchaseUnit,
            unitPrice: purchaseUnitPrice / quantityPerPurchaseUnit,
            custom: false,
            newInventoryItem: line.newInventoryItem,
            ...(line.newInventoryItem ? {
              reorderLevel: Number(line.reorderLevel),
              ...(line.unit.trim().toLowerCase() === 'roll' ? { lengthPerRoll: Number(line.lengthPerRoll), lengthUnit: line.lengthUnit } : {}),
            } : {}),
          })
        }))
      }
      if (isPurchases && column === 'Amount' && purchaseLines.length && !legacyPurchaseEdit) {
        return `Rs ${purchaseGrandTotal}`
      }
      if (isPurchases && column === 'Status' && !legacyPurchaseEdit) return purchaseStatus
      if (isProducts && column === 'Materials') {
        return JSON.stringify(productMaterials.map(material => ({
          materialId: material.custom ? null : Number(material.materialId),
          material: material.material,
          unit: material.unit,
          quantity: Number(material.quantity),
          unitCost: Number(material.unitCost),
          custom: material.custom,
        })))
      }
      if (isProducts && column === 'Cost price' && productMaterials.length) {
        return `Rs ${productMaterialTotal}`
      }
      if (inputTypes?.[column] === 'month' && /^\d{4}-\d{2}$/.test(value)) {
        return new Date(`${value}-01T00:00:00`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
      }
      if (isPurchases && column === 'Date') return value
      if (inputTypes?.[column] === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return new Date(`${value}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
      }
      if (inputTypes?.[column] === 'number' && currencyColumns.has(column) && value) {
        const number = numericValue(value)
        return number === null ? value : `Rs ${number.toLocaleString()}`
      }
      if (inputTypes?.[column] === 'number' && numericSuffixColumns[column] && value) return `${value}${numericSuffixColumns[column]}`
      return value
    })
  }

  function inputExample(column: string) {
    const examples: Record<string, string> = {
      'Item': 'e.g. item name', 'Unit': 'e.g. unit', 'On hand': 'e.g. 12', 'Value': 'e.g. 18000', 'Reorder': 'e.g. 5',
      'Status': 'e.g. status', 'Customer': 'e.g. customer name', 'Phone': 'e.g. phone number',
      'Invoice': 'e.g. invoice number', 'Date': 'e.g. date', 'Amount': 'e.g. 6500', 'Paid': 'e.g. 5000', 'Due': 'e.g. 1500',
      'Method': 'e.g. payment method', 'Received by': 'e.g. staff member', 'Time': 'e.g. time',
      'Vendor': 'e.g. vendor name', 'To pay': 'e.g. 15000', 'Last bill': 'e.g. date',
      'Bill': 'e.g. PUR-201', 'Category': 'e.g. Electricity', 'Description': 'e.g. Monthly bill',
      'Paid from': 'e.g. payment method', 'Partner': 'e.g. partner name',
      'Investment': 'e.g. 500000', 'Withdrawal': 'e.g. 120000', 'Share': 'e.g. 30%', 'Profit': 'e.g. 65000',
      'Staff': 'e.g. staff member', 'Role': 'e.g. role', 'Shift': 'e.g. shift', 'Check in': 'e.g. time',
      'Check out': 'e.g. time', 'Late': 'e.g. minutes', 'Note': 'e.g. note',
      'Report': 'e.g. report name', 'Period': 'e.g. month', 'Generated': 'e.g. date', 'Format': 'e.g. format',
      'Batch': 'e.g. batch ID', 'Type': 'e.g. data type', 'Rows': 'e.g. row count', 'Errors': 'e.g. error count',
      'Backup': 'e.g. backup name', 'Size': 'e.g. size', 'Created': 'e.g. date and time',
      'Template': 'e.g. message template', 'Queued': 'e.g. time', 'Sent': 'e.g. time',
      'Device': 'e.g. device name', 'Last login': 'e.g. date and time',
      'Balance': 'e.g. 12000', 'Aging': 'e.g. 8-30 days', 'Limit': 'e.g. 25000',
      'Total business': 'e.g. 125000', 'Baki': 'e.g. 12000', 'Opt-in': 'e.g. Yes',
      'Action': 'e.g. Payment received',
      'Entity': 'e.g. record ID', 'Before': 'e.g. previous value', 'After': 'e.g. updated value',
    }
    if (inputExamples?.[column]) return inputExamples[column]
    if (entity === 'expenses' && column === 'Receipt') return 'e.g. receipt-001'
    if (entity === 'payments' && column === 'Receipt') return 'e.g. receipt number'
    if (entity === 'audit' && column === 'User') return 'e.g. user name'
    if (entity === 'users' && column === 'User') return 'e.g. Admin'
    return examples[column] || `e.g. ${column}`
  }

  function inputHint(column: string) {
    if (inputHints?.[column]) return inputHints[column]
    const example = inputExample(column).replace(/^e\.g\.\s*/, '')
    const type = inputTypes?.[column] || 'text'
    if (type === 'number' && column === 'Size') return 'Enter the size in megabytes'
    if (type === 'number' && column === 'Late') return 'Enter the number of minutes late'
    if (type === 'number' && column === 'Share') return 'Enter the share as a percentage'
    if (type === 'number') return `Enter a number for ${column}, for example ${example}`
    if (type === 'date') return `Choose a date for ${column}, for example ${example}`
    if (type === 'month') return `Choose a month for ${column}, for example ${example}`
    if (type === 'time') return `Choose a time for ${column}, for example ${example}`
    if (type === 'tel') return `Enter a phone number for ${column}, for example ${example}`
    if (formSelectOptions[column]) return `Select ${column.toLowerCase()} from the list`
    return `Enter ${column.toLowerCase()}, for example ${example}`
  }

  function renderStaffTableCell(column: string, value: string) {
    if (column === 'Staff') {
      const name = value || '—'
      return <div className="flex items-center gap-3"><div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-100 text-sm font-bold text-brand-700">{name.trim()[0]?.toUpperCase() || '?'}</div><div><p className="font-semibold text-slate-900">{name}</p><p className="text-xs text-slate-400">Staff member</p></div></div>
    }
    if (column === 'Role') {
      const roles = staffRoles(value)
      if (!roles.length) return <span className="text-slate-400">—</span>
      const visibleRoles = roles.slice(0, 3)
      return <div title={roles.join(', ')} className="flex max-w-[290px] flex-wrap gap-1">{visibleRoles.map(role => <span key={role} className="rounded-full bg-brand-50 px-2 py-1 text-[11px] font-medium text-brand-700">{role}</span>)}{roles.length > 3 && <span className="rounded-full bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-500">+{roles.length - 3} more</span>}</div>
    }
    if (column === 'Status') {
      const active = value === 'Active'
      return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${active ? 'bg-emerald-50 text-emerald-700' : value === 'Inactive' ? 'bg-slate-100 text-slate-600' : 'bg-slate-50 text-slate-500'}`}>{value || '—'}</span>
    }
    if (column === 'Shift') return value ? <span className="inline-flex rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">{value}</span> : <span className="text-slate-400">—</span>
    if (column === 'Salary') {
      const salary = numericValue(value)
      return salary === null ? <span className="text-slate-400">—</span> : <span className="font-semibold text-slate-900">Rs {salary.toLocaleString()}</span>
    }
    if (column === 'Salary Start Date' || column === 'Salary Date') return <span className="text-slate-600">{formatStaffDate(value)}</span>
    if (column === 'Phone') return value ? <span className="font-medium text-slate-700">{value}</span> : <span className="text-slate-400">—</span>
    return value || '—'
  }

  function updateSort(value: string) {
    if (value === 'newest' || value === 'oldest' || value === 'largest' || value === 'smallest') setSortBy(value)
  }

  function actionLabel(row: string[], record?: { id: number; values: string[] }) {
    const config = statusActions[entity]
    if (config) {
      const status = row[config.index]
      return config.actions[status] || 'View'
    }
    if (entity === 'udharo' || entity === 'vendors' || entity === 'users') return 'View'
    if (!hasActionColumn) return 'View'
    return String(row.at(-1) || 'View')
  }

  async function load() {
    setLoading(true)
    setError('')
    try {
      const result = await api.listEntity(entity)
      setRecords(result)
      setLoaded(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load records')
      setLoaded(true)
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => { load() }, [entity])
  useEffect(() => {
    if (!isPurchases) return
    setPurchaseProductsLoading(true)
    api.listEntity('inventory')
      .then(setPurchaseProducts)
      .catch(e => setError(e instanceof Error ? e.message : 'Unable to load Inventory items'))
      .finally(() => setPurchaseProductsLoading(false))
  }, [isPurchases])
  useEffect(() => {
    if (!isPurchases) return
    api.listEntity('vendors')
      .then(setPurchaseVendors)
      .catch(e => setError(e instanceof Error ? e.message : 'Unable to load vendors'))
  }, [isPurchases])
  useEffect(() => {
    if (!isProducts) return
    setInventoryMaterialsLoading(true)
    setInventoryMaterialsError('')
    api.listEntity('inventory')
      .then(setInventoryMaterials)
      .catch(e => setInventoryMaterialsError(e instanceof Error ? e.message : 'Unable to load inventory materials'))
      .finally(() => setInventoryMaterialsLoading(false))
  }, [isProducts])

  function updatePurchaseLine(index: number, updates: Partial<PurchaseLine>) {
    setPurchaseLines(current => current.map((line, lineIndex) => lineIndex === index ? { ...line, ...updates } : line))
  }

  function selectPurchaseProduct(index: number, productId: string) {
    const product = purchaseProducts.find(candidate => String(candidate.id) === productId)
    if (!product) {
      updatePurchaseLine(index, { productId: '', product: '', sku: '', unit: '', unitPrice: '', custom: false, searchText: '' })
      return
    }
    updatePurchaseLine(index, {
      productId: String(product.id),
      product: product.values[0],
      sku: '',
      unit: product.values[1] || '',
      purchaseUnit: product.values[1] || '',
      customPurchaseUnit: false,
      quantityPerPurchaseUnit: '1',
      unitPrice: '',
      custom: false,
      newInventoryItem: false,
      reorderLevel: '0',
      lengthPerRoll: product.values[6] || '',
      lengthUnit: product.values[7] || '',
      searchText: product.values[0],
    })
  }

  function chooseNewInventoryItem(index: number) {
    const name = purchaseLines[index]?.searchText.trim()
    if (!name) return
    updatePurchaseLine(index, {
      productId: '',
      product: name,
      sku: '',
      unit: '',
      purchaseUnit: '',
      customPurchaseUnit: false,
      quantityPerPurchaseUnit: '1',
      unitPrice: '',
      custom: false,
      newInventoryItem: true,
      reorderLevel: '0',
      lengthPerRoll: '',
      lengthUnit: '',
      searchText: name,
    })
    setPurchaseSearchIndex(null)
  }

  function updateProductMaterial(index: number, updates: Partial<ProductMaterialLine>) {
    setProductMaterials(current => current.map((material, materialIndex) => materialIndex === index ? { ...material, ...updates } : material))
  }

  function selectInventoryMaterial(index: number, materialId: string) {
    if (materialId === '__custom__') {
      setError('')
      updateProductMaterial(index, { materialId: '', material: '', unit: '', unitCost: '', custom: true })
      return
    }
    const material = selectableInventoryMaterials.find(candidate => String(candidate.id) === materialId)
    if (!material) {
      updateProductMaterial(index, { materialId: '', material: '', unit: '', unitCost: '', custom: false })
      return
    }
    const { unit, unitCost, requiresRollLength } = inventoryMaterialUnitCost(material.values)
    if (requiresRollLength) {
      setError('Set this roll material length in Inventory before using it in a product.')
      return
    }
    setError('')
    updateProductMaterial(index, {
      materialId: String(material.id),
      material: material.values[0],
      unit,
      unitCost: unitCost === null ? '' : String(unitCost),
      custom: false,
    })
  }

  function validatePurchaseLines(allowLegacy: boolean) {
    if (!isPurchases) return
    if (purchaseLines.length === 0) {
      if (allowLegacy && legacyPurchaseEdit) return
      throw new Error('Add at least one Inventory item to this bill')
    }
    if (purchaseLines.some(line => {
      const validUnit = !line.newInventoryItem || /^[A-Za-z0-9][A-Za-z0-9 ._/-]{0,23}$/.test(line.unit.trim())
      const validPurchaseUnit = /^[A-Za-z0-9][A-Za-z0-9 ._/-]{0,23}$/.test(line.purchaseUnit.trim())
      const conversion = Number(line.quantityPerPurchaseUnit)
      const sameUnit = line.purchaseUnit.trim().toLowerCase() === line.unit.trim().toLowerCase()
      const validNewRoll = line.unit.trim().toLowerCase() !== 'roll' || (Number.isFinite(Number(line.lengthPerRoll)) && Number(line.lengthPerRoll) > 0 && ['ft', 'in', 'yd', 'm', 'cm', 'mm'].includes(line.lengthUnit))
      return !line.product.trim() || (!line.newInventoryItem && !line.productId) || (line.newInventoryItem && Boolean(line.productId)) || !line.unit.trim() || !line.purchaseUnit.trim() || line.custom || !validUnit || !validPurchaseUnit || !Number.isFinite(conversion) || conversion <= 0 || (sameUnit && conversion !== 1) || !line.quantity || !Number.isFinite(Number(line.quantity)) || Number(line.quantity) <= 0 || !line.unitPrice || !Number.isFinite(Number(line.unitPrice)) || Number(line.unitPrice) < 0 || (line.newInventoryItem && (!Number.isFinite(Number(line.reorderLevel)) || Number(line.reorderLevel) < 0 || !validNewRoll))
    })) {
      throw new Error('Each item needs a stock unit, purchase unit, package size, quantity, and cost price')
    }
    const newItemNames = purchaseLines.filter(line => line.newInventoryItem).map(line => line.product.trim().toLowerCase())
    if (new Set(newItemNames).size !== newItemNames.length) {
      throw new Error('Add each new Inventory item only once per bill')
    }
    if (JSON.stringify(purchaseLines).length > 10000) throw new Error('Product details are too long. Split this into multiple purchase records.')
  }

  function validatePurchaseTotals() {
    if (purchaseDiscount < 0 || purchaseDiscount > purchaseTotal) {
      throw new Error('Discount must be between zero and the items subtotal')
    }
    if (!Number.isFinite(purchaseGrandTotal) || purchaseGrandTotal < 0) {
      throw new Error('Bill total must be a valid non-negative amount')
    }
    if (purchasePaid < 0 || purchasePaid > purchaseGrandTotal) {
      throw new Error('Amount paid cannot exceed the purchase bill total')
    }
  }

  function validateProductMaterials() {
    if (!isProducts || productMaterials.length === 0) return
    if (productMaterials.some(material => !material.material.trim() || (!material.custom && !material.materialId) || (material.custom && Boolean(material.materialId)) || !material.quantity || !Number.isFinite(Number(material.quantity)) || Number(material.quantity) <= 0 || !material.unitCost || !Number.isFinite(Number(material.unitCost)) || Number(material.unitCost) < 0)) {
      throw new Error('Each material needs a name, positive quantity per product, and valid unit cost')
    }
    if (JSON.stringify(productMaterials).length > 10000) throw new Error('Material details are too long to save on this product')
  }

  async function create(e: FormEvent) {
    e.preventDefault()
    setError('')
    try {
      validatePurchaseLines(false)
      validatePurchaseTotals()
      validateProductMaterials()
      if (entity === 'staff' && !staffRoles(form[inputColumns.indexOf('Role')] || '').length) throw new Error('Select at least one role for this staff member')
      await api.createEntity(entity, serializedForm())
      setModal(null)
      setMessage(isPurchases ? 'Purchase saved. Inventory and vendor balance updated.' : 'Record added successfully')
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to add record')
    }

  }

  async function saveEdit(e: FormEvent) {
    e.preventDefault()
    if (editId === null) return
    setError('')
    try {
      validatePurchaseLines(true)
      if (isPurchases && !legacyPurchaseEdit) validatePurchaseTotals()
      validateProductMaterials()
      if (entity === 'staff' && !staffRoles(form[inputColumns.indexOf('Role')] || '').length) throw new Error('Select at least one role for this staff member')
      if (statusOnly && entity === 'billing') {
        const statusIndex = inputColumns.indexOf('Status')
        const result = await api.entityAction(entity, editId, 'Set status', { status: form[statusIndex] })
        if (result.values) setRecords(current => current.map(r => r.id === editId ? { ...r, values: result.values! } : r))
        setModal(null)
        setMessage(result.message || 'Bill status updated')
        return
      }
      const result = await api.updateEntity(entity, editId, serializedForm())
      setRecords(current => current.map(r => r.id === editId ? { ...r, values: result.values } : r))
      setModal(null)
      setMessage(isPurchases ? 'Purchase bill updated; inventory and vendor balances reconciled.' : 'Record updated successfully')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to update record')
    }

  }

  async function deleteRecord(row: string[], id?: number) {
    if (!id || !window.confirm(`Delete ${row[0] || title} permanently?`)) return
    setError('')
    try {
      await api.deleteEntity(entity, id)
      setRecords(current => current.filter(record => record.id !== id))
      setMessage('Record deleted successfully')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to delete record')
    }
  }

  function openEdit(row: string[], id?: number) {
    if (!id) return
    const record = records.find(candidate => candidate.id === id)
    const lines = parsePurchaseLines(record?.values[6])
    const materials = parseProductMaterials(record?.values[9])
    if (isPurchases && lines === null) {
      setError('Product details on this purchase could not be read, so it cannot be edited safely.')
      return
    }
    if (isProducts && materials === null) {
      setError('Material details on this product could not be read, so it cannot be edited safely.')
      return
    }
    setEditId(id)
    const values = record?.values || row
    setForm(Array.from({ length: inputColumns.length }, (_, index) => values[index] || ''))
    if (isPurchases) {
      setPurchaseLines(lines || [])
      const isLegacyEdit = record?.values[9] !== 'Auto-posted'
      setLegacyPurchaseEdit(isLegacyEdit)
      setPurchaseSearchIndex(null)
    }
    if (isProducts) setProductMaterials(materials || [])
    setRoleSearch('')
    setModal('edit')
  }

  async function performAction(row: string[], id?: number, overrideAction?: string) {
    const action = overrideAction || actionLabel(row, records.find(r => r.id === id))
    const isStatusAction = Boolean(statusActions[entity] && action !== 'View')
    if (action === 'View') {
      setDetail(row)
      setModal('detail')
      return
    }

    if (action === 'Edit') {
      openEdit(row, id)
      return
    }

    if (action === 'Pay' || action === 'Restore' || action === 'Retry' || isStatusAction) {
      if (id) {
        try {
          const result = await api.entityAction(entity, id, action)
          setMessage(result.message || `${action} completed`)
          if (result.values) {
            setRecords(current => current.map(r => r.id === id ? { ...r, values: result.values! } : r))
          }
          if (result.download && result.content) {
            const url = URL.createObjectURL(new Blob([result.content], { type: 'text/plain' }))
            const link = document.createElement('a')
            link.href = url; link.download = result.download; link.click()
            URL.revokeObjectURL(url)
          }
        } catch (e) {
          setError(e instanceof Error ? e.message : 'Action failed')
          return
        }
      }
      if (!isStatusAction) {
        setDetail(row)
        setModal('detail')
      }
    } else {
      setDetail(row)
      setModal('detail')
    }
  }

  async function printBill(row: string[], id?: number) {
    if (!id) {
      setError('This bill must be saved before printing')
      return
    }
    const printWindow = window.open('', '_blank')
    if (!printWindow) {
      setError('Please allow pop-ups to print the bill')
      return
    }
    setError('')
    try {
      const result = await api.entityAction('billing', id, 'Print Bill')
      const bill = result.bill || {
        invoice: row[0], customer: row[1], date: row[2], amount: row[3], paid: row[4], due: row[5], status: row[6],
      }
      const invoice = escapeHtml(bill.invoice)
      const customer = escapeHtml(bill.customer)
      const date = escapeHtml(bill.date)
      const amount = escapeHtml(bill.amount)
      const paid = escapeHtml(bill.paid)
      const due = escapeHtml(bill.due)
      const status = escapeHtml(bill.status)
      printWindow.document.write(`<!doctype html><html><head><title>Bill ${invoice}</title><style>
        body{font-family:Arial,sans-serif;color:#172033;margin:0;padding:32px}.bill{max-width:760px;margin:auto;border:1px solid #cbd5e1;padding:32px}
        h1{margin:0;font-size:26px}.muted{color:#64748b;font-size:13px}.head{display:flex;justify-content:space-between;border-bottom:2px solid #2563eb;padding-bottom:20px;margin-bottom:24px}
        table{width:100%;border-collapse:collapse;margin-top:24px}th,td{padding:12px;border-bottom:1px solid #e2e8f0;text-align:left}th{background:#f8fafc}
        .total{margin-top:24px;text-align:right;font-size:18px}.status{display:inline-block;padding:5px 12px;border-radius:999px;background:#eff6ff;color:#1d4ed8;font-weight:bold}
        @media print{body{padding:0}.bill{border:0;max-width:none}}
      </style></head><body><div class="bill"><div class="head"><div><h1>OM Digital Media</h1><p class="muted">Pirdi Chowk, Janakpurdham<br/>Print · Design · Tech</p></div><div style="text-align:right"><h2>INVOICE</h2><p>${invoice}</p></div></div>
        <p><b>Customer:</b> ${customer}</p><p><b>Date:</b> ${date}</p><table><thead><tr><th>Description</th><th>Amount</th></tr></thead><tbody><tr><td>Business service / product</td><td>${amount}</td></tr></tbody></table>
        <div class="total"><p>Amount: <b>${amount}</b></p><p>Paid: <b>${paid}</b></p><p>Balance due: <b>${due}</b></p><p>Status: <span class="status">${status}</span></p></div>
        <p class="muted" style="margin-top:40px">Thank you for your business.</p></div></body></html>`)
      printWindow.document.close()
      printWindow.focus()
      printWindow.print()
      setMessage(`Print view opened for ${bill.invoice}`)
    } catch (e) {
      printWindow.close()
      setError(e instanceof Error ? e.message : 'Unable to print bill')
    }
  }

  const sourceRows = (loaded ? records.map((record, index) => ({
    record,
    row: entity === 'staff' ? Array.from({ length: visibleInputColumns.length }, (_, columnIndex) => record.values[columnIndex] ?? '')
      : isProducts ? Array.from({ length: columns.length }, (_, columnIndex) => columnIndex === 9
      ? productMaterialsLabel(record.values[9])
      : columnIndex === 8 && record.values[7] !== 'Yes' ? '—'
        : record.values[columnIndex] ?? (columnIndex === 7 ? 'No' : columnIndex === 8 ? '0' : ''))
      : isPurchases ? [...record.values.slice(0, 6), purchaseProductsLabel(record.values[6])]
        : isInventory ? record.values.slice(0, columns.length)
          : record.values,
    index,
  })) : rows.map((row, index) => ({ record: undefined, row, index })))
  const filterOptions = (filterColumnsByEntity[entity] || []).flatMap(column => {
    const index = columns.indexOf(column)
    if (index < 0) return []
    const options = Array.from(new Set(sourceRows.flatMap(({ row }) => {
      const value = String(row[index] ?? '')
      return entity === 'staff' && column === 'Role' ? staffRoles(value) : [value]
    }).filter(value => value && value !== '—')))
    return options.length ? [{ column, index, options }] : []
  })
  const formSelectOptions: Record<string, string[]> = {}
  for (const { column, options } of filterOptions) {
    if (!inputTypes?.[column]) formSelectOptions[column] = options
  }
  for (const [column, options] of Object.entries(formOptionsByEntity[entity] || {})) {
    formSelectOptions[column] = Array.from(new Set([...(formSelectOptions[column] || []), ...options]))
  }
  for (const [column, options] of Object.entries(selectOptions || {})) {
    formSelectOptions[column] = Array.from(new Set([...(formSelectOptions[column] || []), ...options]))
  }
  const rangeColumn = rangeColumnByEntity[entity]
  const rangeColumnIndex = rangeColumn ? columns.indexOf(rangeColumn) : -1
  const hasRangeFilter = rangeColumnIndex >= 0
  const filteredRows = sourceRows.filter(({ row, record }) => {
    const needle = query.trim().toLowerCase()
    const matchesQuery = !needle || row.some(cell => String(cell).toLowerCase().includes(needle))
    const matchesCreatedDate = !createdDate || record?.created_at?.slice(0, 10) === createdDate
    const amount = hasRangeFilter ? numericValue(row[rangeColumnIndex]) : null
    const matchesRange = (!minRange || amount !== null && amount >= Number(minRange))
      && (!maxRange || amount !== null && amount <= Number(maxRange))
    const matchesColumns = filterOptions.every(({ column, index }) => {
      const selected = columnFilters[column]
      return !selected || (entity === 'staff' && column === 'Role'
        ? staffRoles(String(row[index] ?? '')).includes(selected)
        : String(row[index] ?? '') === selected)
    })
    return matchesQuery && matchesCreatedDate && matchesRange && matchesColumns
  })
  const sortedRows = [...filteredRows].sort((a, b) => {
    if (hasRangeFilter && (sortBy === 'largest' || sortBy === 'smallest')) {
      const amountA = numericValue(a.row[rangeColumnIndex]) ?? 0
      const amountB = numericValue(b.row[rangeColumnIndex]) ?? 0
      return sortBy === 'largest' ? amountB - amountA : amountA - amountB
    }
    const timeA = Date.parse(a.record?.created_at || '') || a.index
    const timeB = Date.parse(b.record?.created_at || '') || b.index
    return sortBy === 'newest' ? timeB - timeA : timeA - timeB
  })

  function renderFormFields(editing: boolean) {
    const usesRollLength = isInventory && form[inputColumns.indexOf('Unit')]?.toLowerCase() === 'roll'
    const tracksFinishedStock = isProducts && form[inputColumns.indexOf('Track stock')] === 'Yes'
    return <>
      <div className="grid gap-4 sm:grid-cols-2">{inputColumns.filter(column => !(isPurchases && column === 'Products') && !(isProducts && column === 'Materials') && !(isProducts && column === 'Stock on hand' && !tracksFinishedStock) && !(isInventory && ['Length per roll', 'Length unit'].includes(column) && !usesRollLength) && !(hiddenOnAdd.includes(column) && !editing)).map(column => {
        const i = inputColumns.indexOf(column)
        const purchaseAmountField = isPurchases && column === 'Amount' && !(editing && legacyPurchaseEdit)
        const calculatedStatus = isPurchases && column === 'Status' && !(editing && legacyPurchaseEdit)
        const calculatedProductCost = isProducts && column === 'Cost price' && productMaterials.length > 0
        const value = purchaseAmountField ? String(purchaseGrandTotal) : calculatedStatus ? purchaseStatus : calculatedProductCost ? String(productMaterialTotal) : inputValue(column, form[i] || '')
        const isStaffRole = entity === 'staff' && column === 'Role'
        const selectedStaffRoles = isStaffRole ? staffRoles(form[i] || '') : []
        const filteredStaffRoles = isStaffRole
          ? formSelectOptions[column].filter(option => option.toLowerCase().includes(roleSearch.trim().toLowerCase()))
          : []
        return <div key={column} className={isStaffRole ? 'sm:col-span-2' : undefined}>
          <label className="label">{purchaseAmountField ? 'Bill total (after discount)' : calculatedStatus ? 'Bill status (from paid amount)' : calculatedProductCost ? 'Cost price (from materials)' : isPurchases && column === 'Paid' ? 'Paid / advance' : isPurchases && column === 'Vendor phone' ? 'Vendor phone (optional)' : column}</label>
          {isStaffRole
            ? <fieldset className="rounded-xl border border-slate-200 bg-slate-50/40 p-4">
                <legend className="sr-only">Select one or more staff roles</legend>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-slate-500">Select one or more roles. A staff member can handle multiple roles.</p>
                  <span className="rounded-full bg-brand-100 px-2.5 py-1 text-xs font-semibold text-brand-700">{selectedStaffRoles.length} selected</span>
                </div>
                {selectedStaffRoles.length > 0 && <div className="mb-3 flex flex-wrap gap-2">
                  {selectedStaffRoles.map(role => <button key={role} type="button" title={`Remove ${role}`} onClick={() => updateFormValue(i, toggleStaffRole(form[i] || '', role))} className="inline-flex items-center gap-1 rounded-full border border-brand-200 bg-white px-3 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50">{role}<X size={13} /></button>)}
                </div>}
                <div className="relative mb-3">
                  <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
                  <input type="search" value={roleSearch} onChange={e => setRoleSearch(e.target.value)} className="field w-full pl-9" placeholder="Search roles..." aria-label="Search staff roles" />
                </div>
                <div className="grid max-h-72 gap-2 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 sm:grid-cols-2">
                  {filteredStaffRoles.length ? filteredStaffRoles.map(option => <label key={option} className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-brand-50">
                    <input type="checkbox" checked={selectedStaffRoles.includes(option)} onChange={() => updateFormValue(i, toggleStaffRole(form[i] || '', option))} />
                    <span>{option}</span>
                  </label>) : <p className="col-span-full px-3 py-6 text-center text-sm text-slate-500">No roles match “{roleSearch}”.</p>}
                </div>
              </fieldset>
            : purchaseAmountField || calculatedStatus || calculatedProductCost
            ? <><input className="field bg-slate-50" type={purchaseAmountField ? 'number' : 'text'} value={value} readOnly aria-label={purchaseAmountField ? 'Bill total after discount' : calculatedStatus ? 'Bill status from paid amount' : 'Cost price calculated from materials'} />{purchaseAmountField && <p className="mt-1 text-xs text-slate-500">Calculated from the item costs and bill discount.</p>}</>
            : isPurchases && column === 'Vendor'
              ? <><input className="field" list="purchase-vendor-list" required value={form[i] || ''} onChange={e => updatePurchaseVendor(e.target.value)} placeholder="Choose an existing vendor or enter a new one" /><datalist id="purchase-vendor-list">{purchaseVendors.map(vendor => <option key={vendor.id} value={vendor.values[0]} />)}</datalist><p className="mt-1 text-xs text-slate-500">A new vendor is added automatically when this bill is saved.</p></>
              : editing && statusOnly && column !== 'Status'
                ? <input className="field disabled:bg-slate-100 disabled:text-slate-500" disabled title={`${column} can only be changed from Orders`} type={inputTypes?.[column] || 'text'} value={value} />
                : formSelectOptions[column]
                  ? <select className="field" title={inputHint(column)} required value={form[i] || ''} onChange={e => updateFormValue(i, e.target.value)}><option value="" disabled>Select {column.toLowerCase()}</option>{formSelectOptions[column].map(option => <option key={option} value={option}>{option}</option>)}</select>
                  : <input className="field disabled:bg-slate-100 disabled:text-slate-500" title={inputHint(column)} placeholder={inputExample(column)} type={inputTypes?.[column] || 'text'} min={inputTypes?.[column] === 'number' ? 0 : undefined} step={inputTypes?.[column] === 'number' ? 'any' : undefined} required={column !== 'Vendor phone' && !(entity === 'staff' && ['Salary', 'Salary Start Date', 'Salary Date'].includes(column))} disabled={editing && disabledOnEdit.includes(column)} value={value} onChange={e => updateFormValue(i, e.target.value)} />}
        </div>
      })}</div>
      {isPurchases && editing && !legacyPurchaseEdit && <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">Editing this posted bill reverses and reapplies its stock and vendor balance changes. It will be blocked if any affected inventory has changed since the bill was recorded.</p>}
      {isPurchases && <section className="mt-5 rounded-xl border border-slate-200 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div><h3 className="font-semibold text-slate-900">Items on this bill</h3><p className="text-xs text-slate-500">Enter the supplier’s package, quantity, and cost. Package size converts the purchase into your inventory stock unit, and the per-stock-unit cost is calculated automatically.</p></div>
          <button type="button" className="btn-secondary py-1.5" onClick={() => setPurchaseLines(current => [...current, blankPurchaseLine()])}><Plus size={15} /> Add item</button>
        </div>
        {purchaseProducts.length === 0 && !purchaseProductsLoading && <p className="mb-3 text-sm text-slate-500">No Inventory items yet. Type an item name above and add it through this bill.</p>}
        {purchaseLines.map((line, index) => {
          const searchTerm = line.searchText.trim().toLocaleLowerCase()
          const isRollUnit = line.unit.trim().toLowerCase() === 'roll'
          const matchingProducts = purchaseProducts.filter(product =>
            product.values[0]?.toLocaleLowerCase().includes(searchTerm)
          ).slice(0, 20)
          const exactInventoryMatch = purchaseProducts.some(product => product.values[0]?.trim().toLocaleLowerCase() === searchTerm)
          const purchaseUnitSelection = line.customPurchaseUnit ? '__custom__' : line.purchaseUnit.trim().toLowerCase() === line.unit.trim().toLowerCase() ? '__stock__' : line.purchaseUnit.trim().toLowerCase()
          const sameUnit = line.purchaseUnit.trim().toLowerCase() === line.unit.trim().toLowerCase()
          const conversion = Number(line.quantityPerPurchaseUnit)
          const stockQuantity = Number(line.quantity) * conversion
          const stockUnitCost = (Number(line.quantity) * Number(line.unitPrice) - (purchaseLineDiscounts[index] || 0)) / stockQuantity
          const itemReady = Boolean(line.unit.trim() && (line.productId || line.newInventoryItem))
          const hasCostInput = line.unitPrice.trim() !== '' && Number.isFinite(stockUnitCost)
          return <div key={index} className="grid gap-3 border-t border-slate-100 py-3 sm:grid-cols-2">
            <div className="relative sm:col-span-2">
              <label className="label" htmlFor={`purchase-product-search-${index}`}>{line.newInventoryItem ? 'New Inventory item' : 'Inventory item'}</label>
              <input id={`purchase-product-search-${index}`} className="field pr-12" type="search" role="combobox" aria-autocomplete="list" aria-expanded={purchaseSearchIndex === index} aria-controls={purchaseSearchIndex === index ? `purchase-products-${index}` : undefined} autoComplete="off" value={line.searchText || (line.productId ? line.product : '')} onFocus={() => setPurchaseSearchIndex(index)} onBlur={() => window.setTimeout(() => setPurchaseSearchIndex(current => current === index ? null : current), 120)} onChange={e => {
                const searchText = e.target.value
                setPurchaseLines(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, productId: '', product: item.newInventoryItem ? searchText : '', sku: '', unit: item.newInventoryItem ? item.unit : '', purchaseUnit: item.newInventoryItem ? item.purchaseUnit : '', unitPrice: '', custom: false, searchText } : item))
                setPurchaseSearchIndex(index)
              }} placeholder="Search Inventory items" />
              <button type="button" aria-label="Remove item" title="Remove item" disabled={purchaseLines.length === 1} onClick={() => { setPurchaseLines(current => current.filter((_, lineIndex) => lineIndex !== index)); setPurchaseSearchIndex(null) }} className="btn-secondary absolute right-0 top-6 h-10 w-9 p-0 text-red-600 disabled:cursor-not-allowed disabled:opacity-40"><Trash2 size={16} /></button>
              {purchaseSearchIndex === index && <div id={`purchase-products-${index}`} role="listbox" className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
                {purchaseProductsLoading
                  ? <p className="px-3 py-2 text-sm text-slate-500">Loading Inventory items...</p>
                  : matchingProducts.length
                    ? matchingProducts.map(product => <button type="button" role="option" aria-selected={line.productId === String(product.id)} key={product.id} onMouseDown={e => e.preventDefault()} onClick={() => { selectPurchaseProduct(index, String(product.id)); setPurchaseSearchIndex(null) }} className="block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-slate-50">{product.values[0]}{product.values[1] ? <span className="text-slate-500"> · {product.values[1]}</span> : null}</button>)
                    : <p className="px-3 py-2 text-sm text-slate-500">{searchTerm ? 'No matching Inventory item.' : 'Start typing to search Inventory.'}</p>}
                {!purchaseProductsLoading && searchTerm && !exactInventoryMatch && <button type="button" role="option" onMouseDown={e => e.preventDefault()} onClick={() => chooseNewInventoryItem(index)} className="block w-full rounded-md border-t border-slate-100 px-3 py-2 text-left text-sm font-medium text-brand-700 hover:bg-brand-50">Add “{line.searchText.trim()}” as a new Inventory item</button>}
                {searchTerm && exactInventoryMatch && <p className="border-t border-slate-100 px-3 py-2 text-xs text-slate-500">This item already exists. Select it above to avoid duplicates.</p>}
              </div>}
              {line.newInventoryItem && <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <label><span className="label">Inventory stock unit</span><input className="field" list={`purchase-stock-unit-options-${index}`} required maxLength={24} value={line.unit} onChange={e => updatePurchaseLine(index, { unit: e.target.value, ...(!line.purchaseUnit.trim() || line.purchaseUnit.trim().toLowerCase() === line.unit.trim().toLowerCase() ? { purchaseUnit: e.target.value, quantityPerPurchaseUnit: '1' } : {}), lengthPerRoll: '', lengthUnit: '' })} placeholder="Choose or type unit" /><datalist id={`purchase-stock-unit-options-${index}`}><option value="roll" label="Roll" /><option value="pcs" label="Pieces" /><option value="sheet" label="Sheet" /><option value="ft" label="Feet" /><option value="kg" label="Kilograms" /><option value="litre" label="Litre" /><option value="liter" label="Liter" /><option value="box" label="Box" /></datalist><span className="mt-1 block text-xs text-slate-500">This is the unit used to track stock.</span></label>
                <label><span className="label">Low-stock alert at ({line.unit || 'unit'})</span><input className="field" type="number" min="0" step="any" required value={line.reorderLevel} onChange={e => updatePurchaseLine(index, { reorderLevel: e.target.value })} /></label>
                {isRollUnit && <>
                  <label><span className="label">Length per roll</span><input className="field" type="number" min="0.000001" step="any" required value={line.lengthPerRoll} onChange={e => updatePurchaseLine(index, { lengthPerRoll: e.target.value })} /></label>
                  <label><span className="label">Length unit</span><select className="field" required value={line.lengthUnit} onChange={e => updatePurchaseLine(index, { lengthUnit: e.target.value })}><option value="" disabled>Select length unit</option>{['ft', 'in', 'yd', 'm', 'cm', 'mm'].map(unit => <option key={unit} value={unit}>{unit}</option>)}</select></label>
                </>}
              </div>}
            </div>
            {!line.newInventoryItem && line.productId && <p className="text-xs text-slate-500 sm:col-span-2">Inventory stock unit: <strong>{line.unit || 'not set'}</strong>{isRollUnit && line.lengthPerRoll && line.lengthUnit ? ` · ${line.lengthPerRoll} ${line.lengthUnit} per roll` : ''}</p>}
            {!itemReady
              ? <p className="text-xs text-slate-500 sm:col-span-2">{line.newInventoryItem ? 'Choose the inventory stock unit for this new item to continue.' : line.productId ? 'This Inventory item has no saved stock unit. It cannot be purchased until its unit is set.' : 'Select an Inventory item or choose “Add as new” from the search results to continue.'}</p>
              : <>
                <label><span className="label">Purchase unit</span><select className="field" required value={purchaseUnitSelection} onChange={e => {
                  const value = e.target.value
                  if (value === '__stock__') updatePurchaseLine(index, { purchaseUnit: line.unit, customPurchaseUnit: false, quantityPerPurchaseUnit: '1' })
                  else if (value === '__custom__') updatePurchaseLine(index, { purchaseUnit: line.customPurchaseUnit ? line.purchaseUnit : '', customPurchaseUnit: true })
                  else updatePurchaseLine(index, { purchaseUnit: value, customPurchaseUnit: false, quantityPerPurchaseUnit: '1' })
                }}><option value="__stock__">Same as stock unit ({line.unit})</option>{commonPurchaseUnits.map(unit => <option key={unit} value={unit}>{unit}</option>)}<option value="__custom__">Other unit…</option></select>{line.customPurchaseUnit && <input className="field mt-2" aria-label="Custom purchase unit" required maxLength={24} value={line.purchaseUnit} onChange={e => updatePurchaseLine(index, { purchaseUnit: e.target.value })} placeholder="e.g. tin" />}</label>
                <label><span className="label">Quantity purchased ({line.purchaseUnit || 'unit'})</span><input className="field" type="number" min="0.01" step="any" required value={line.quantity} onChange={e => updatePurchaseLine(index, { quantity: e.target.value })} /></label>
                <label><span className="label">Stock units per {line.purchaseUnit || 'unit'} ({line.unit})</span><input className="field" type="number" min="0.000001" step="any" required readOnly={sameUnit} value={sameUnit ? '1' : line.quantityPerPurchaseUnit} onChange={e => updatePurchaseLine(index, { quantityPerPurchaseUnit: e.target.value })} /></label>
                <label><span className="label">Cost per {line.purchaseUnit || 'unit'} (Rs)</span><input className="field" type="number" min="0" step="any" required value={line.unitPrice} onChange={e => updatePurchaseLine(index, { unitPrice: e.target.value })} /></label>
                <div className="text-xs text-slate-600 sm:col-span-2">{hasCostInput && Number.isFinite(stockQuantity) && stockQuantity > 0 ? <>Inventory receives <strong>{stockQuantity.toLocaleString()} {line.unit}</strong>; effective inventory cost: <strong>Rs {stockUnitCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })} / {line.unit}</strong></> : <>Enter the package cost to calculate stock value and cost per {line.unit}.</>}</div>
              </>}
          </div>
        })}
        <div className="mt-2 border-t border-slate-200 pt-3 text-right text-sm font-semibold text-slate-800">Items subtotal: Rs {purchaseTotal.toLocaleString()}</div>
      </section>}
      {isProducts && <section className="mt-5 rounded-xl border border-slate-200 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div><h3 className="font-semibold text-slate-900">Materials per product</h3><p className="text-xs text-slate-500">Choose Inventory materials or add custom ones; custom materials affect cost only. Roll cost per length uses total Value ÷ (roll count × length per roll). Increasing stock on a tracked product records production and consumes its linked Inventory recipe; sales deduct finished stock at Ready. Track stock No consumes linked materials when its order enters Printing.</p></div>
          <button type="button" className="btn-secondary py-1.5" onClick={() => setProductMaterials(current => [...current, blankProductMaterial()])}><Plus size={15} /> Add material</button>
        </div>
        {inventoryMaterialsError && <p role="alert" className="mb-3 text-sm text-red-700">Inventory materials could not be loaded: {inventoryMaterialsError}</p>}
        {selectableInventoryMaterials.length === 0 && !inventoryMaterialsLoading && !inventoryMaterialsError && <p className="mb-3 text-sm text-slate-500">No named Inventory items yet. You can still add a custom material and enter its unit cost.</p>}
        {productMaterials.map((material, index) => <div key={index} className="grid gap-3 border-t border-slate-100 py-3 sm:grid-cols-[minmax(0,1fr)_110px_140px_36px]">
          <div className="space-y-2">
            <label><span className="label">Material</span><select className="field" required value={material.custom ? '__custom__' : material.materialId} onChange={e => selectInventoryMaterial(index, e.target.value)}><option value="" disabled>Select material</option>                        {selectableInventoryMaterials.map(option => {
              const { unit, unitCost, requiresRollLength } = inventoryMaterialUnitCost(option.values)
              return <option key={option.id} value={option.id} disabled={requiresRollLength}>{option.values[0]}{unit ? ` · ${unit}` : ''}{unitCost !== null ? ` · Rs ${unitCost.toLocaleString()}/${unit || 'unit'}` : ''}{requiresRollLength ? ' · set roll length in Inventory' : ''}</option>
            })}<option value="__custom__">Custom material (not tracked in Inventory)</option></select></label>
            {material.custom && <>
              <label><span className="label">Custom material name</span><input className="field" required value={material.material} onChange={e => updateProductMaterial(index, { material: e.target.value })} placeholder="e.g. laminate" /></label>
              <label><span className="label">Unit</span><input className="field" value={material.unit} onChange={e => updateProductMaterial(index, { unit: e.target.value })} placeholder="e.g. sheet" /></label>
            </>}
          </div>
          <label><span className="label">Qty per product ({material.unit || 'unit'})</span><input className="field" type="number" min="0.000001" step="any" required value={material.quantity} onChange={e => updateProductMaterial(index, { quantity: e.target.value })} /></label>
          <label><span className="label">Unit cost (Rs / {material.unit || 'unit'})</span><input className="field" type="number" min="0" step="any" required value={material.unitCost} onChange={e => updateProductMaterial(index, { unitCost: e.target.value })} placeholder={inventoryMaterialsLoading ? 'Loading' : ''} /></label>
          <button type="button" aria-label="Remove material" title="Remove material" onClick={() => setProductMaterials(current => current.filter((_, materialIndex) => materialIndex !== index))} className="btn-secondary mt-6 h-10 w-9 p-0 text-red-600"><Trash2 size={16} /></button>
        </div>)}
        <div className="mt-2 border-t border-slate-200 pt-3 text-right text-sm font-semibold text-slate-800">Total material cost per product: Rs {productMaterialTotal.toLocaleString()}</div>
      </section>}
    </>
  }

  return (
    <div className="card overflow-hidden">
      {message && <div className="flex items-center justify-between bg-emerald-50 px-5 py-3 text-sm text-emerald-700"><span>{message}</span><button onClick={() => setMessage('')}><X size={16} /></button></div>}
      {error && <div className="bg-red-50 px-5 py-3 text-sm text-red-700">{error}</div>}
      <div className="border-b border-slate-100 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="font-bold text-slate-900">{title}</h2><p className="text-xs text-slate-500">{filteredRows.length} records found</p></div>
          {!readOnly && !statusOnly && <button className="btn-primary" onClick={() => { setError(''); setRoleSearch(''); setForm(newForm()); if (isPurchases) { setPurchaseLines([blankPurchaseLine()]); setLegacyPurchaseEdit(false); setPurchaseSearchIndex(null) } if (isProducts) setProductMaterials([]); setModal('add') }}><Plus size={16} /> {isPurchases ? 'Record bill' : 'Add new'}</button>}
        </div>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="relative w-full min-w-[220px] sm:flex-1">
            <span className="sr-only">Search {title}</span><Search className="absolute left-3 top-2.5 text-slate-400" size={16} />
            <input type="search" value={query} onChange={e => setQuery(e.target.value)} className="field w-full pl-9" placeholder={`Search ${title.toLowerCase()}...`} />
          </label>
          <label className="space-y-1"><span className="block text-xs font-medium text-slate-500">Sort by</span><select className="field w-40" value={sortBy} onChange={e => updateSort(e.target.value)} aria-label={`Sort ${title}`}><option value="newest">Newest</option><option value="oldest">Oldest</option>{hasRangeFilter && <><option value="largest">Largest {rangeColumn?.toLowerCase()}</option><option value="smallest">Smallest {rangeColumn?.toLowerCase()}</option></>}</select></label>
          <label className="space-y-1"><span className="block text-xs font-medium text-slate-500">Created date</span><input className="field w-40" type="date" value={createdDate} onChange={e => setCreatedDate(e.target.value)} aria-label={`Filter ${title} by created date`} /></label>
          {hasRangeFilter && <div className="space-y-1"><span className="block text-xs font-medium text-slate-500">{rangeColumn} range</span><div className="flex gap-2"><input className="field w-28" type="number" min="0" value={minRange} onChange={e => setMinRange(e.target.value)} placeholder="Min" aria-label={`Minimum ${rangeColumn}`} /><input className="field w-28" type="number" min="0" value={maxRange} onChange={e => setMaxRange(e.target.value)} placeholder="Max" aria-label={`Maximum ${rangeColumn}`} /></div></div>}
          {filterOptions.map(({ column, options }) => <label key={column} className="space-y-1"><span className="block text-xs font-medium text-slate-500">{column}</span><select className="field w-36" value={columnFilters[column] || ''} onChange={e => setColumnFilters(current => ({ ...current, [column]: e.target.value }))} aria-label={`Filter ${title} by ${column}`}><option value="">All</option>{options.map(option => <option key={option} value={option}>{option}</option>)}</select></label>)}
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className={`w-full border-separate border-spacing-0 ${entity === 'staff' ? 'min-w-[1500px]' : entity === 'billing' ? 'min-w-[1050px]' : 'min-w-[900px]'}`}>
          <thead className="table-head"><tr>{displayColumns.map(c => <th key={c} className={`sticky top-0 z-10 whitespace-nowrap px-4 py-3 ${c === 'Action' || c === 'Actions' ? 'right-0 z-30 w-px border-l border-slate-200 bg-slate-50 text-center shadow-[-8px_0_12px_-12px_rgba(15,23,42,.35)]' : ''}`}>{c}</th>)}</tr></thead>
          <tbody>{loading && !records.length ? <tr><td colSpan={displayColumns.length} className="px-5 py-8 text-center text-sm text-slate-400">Loading records...</td></tr> : sortedRows.length === 0 ? <tr><td colSpan={displayColumns.length} className="px-5 py-8 text-center text-sm text-slate-400">{entity === 'products' ? 'No products found. Add your first product to start managing prices.' : 'No records found.'}</td></tr> : sortedRows.map(({ row, record }, i) => {
            const action = actionLabel(row as string[], record)
            return <tr key={record?.id || i} className="group border-t border-slate-100 hover:bg-slate-50">{row.map((cell, j) => {
              const column = visibleInputColumns[j]
              const staffCell = entity === 'staff' && column ? renderStaffTableCell(column, String(cell ?? '')) : null
              return <td key={j} className={`px-4 py-3 text-sm ${entity === 'staff' && column === 'Role' ? 'whitespace-normal' : 'whitespace-nowrap'}`}>{staffCell ?? cell}</td>
            })}<td className="sticky right-0 z-10 w-px whitespace-nowrap border-l border-slate-100 bg-white px-3 py-2.5 shadow-[-8px_0_12px_-12px_rgba(15,23,42,.35)] group-hover:bg-slate-50"><div className="flex flex-nowrap items-center justify-end gap-1.5">{(!readOnly || statusOnly) && <button aria-label={isPurchases ? 'Edit purchase bill' : statusOnly ? 'Change bill status' : 'Edit record'} title={isPurchases ? 'Edit purchase bill' : statusOnly ? 'Change bill status' : 'Edit record'} className="btn-secondary h-8 w-8 shrink-0 p-0" onClick={() => openEdit(row as string[], record?.id)}><Pencil size={15} /></button>}{entity === 'billing' && <button aria-label="Print bill" title="Print bill" className="btn-primary h-8 w-8 shrink-0 p-0" onClick={() => printBill(row as string[], record?.id)}><Printer size={15} /></button>} {!statusOnly && action !== 'View' && <button className="btn-secondary h-8 shrink-0 whitespace-nowrap px-2.5 text-xs" onClick={() => performAction(row as string[], record?.id)}>{action}</button>}<button aria-label="View record" title="View record" className="btn-secondary h-8 w-8 shrink-0 p-0" onClick={() => performAction(row as string[], record?.id, 'View')}><Eye size={15} /></button>{allowDelete && !readOnly && !statusOnly && <button aria-label="Delete record" title="Delete record" className="btn-secondary h-8 w-8 shrink-0 p-0 text-red-600" onClick={() => deleteRecord(row as string[], record?.id)}><Trash2 size={15} /></button>}</div></td></tr>
          })}</tbody>
        </table>
      </div>
      {modal && <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4" onMouseDown={() => setModal(null)}>
        <div className={`max-h-[calc(100vh-2rem)] w-full overflow-y-auto ${entity === 'staff' ? 'max-w-2xl' : isPurchases || isProducts ? 'max-w-3xl' : 'max-w-lg'} rounded-2xl bg-white p-6 shadow-2xl`} onMouseDown={e => e.stopPropagation()}>
          <div className="mb-5 flex items-center justify-between"><h2 className="text-lg font-bold text-slate-900">{modal === 'add' ? isPurchases ? 'Record purchase bill' : `Add ${title}` : modal === 'edit' ? statusOnly ? 'Change bill status' : isPurchases ? 'Edit purchase bill' : `Edit ${title}` : 'Record details'}</h2><button onClick={() => setModal(null)}><X size={20} /></button></div>
          {error && <div role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
          {modal === 'add' ? <form onSubmit={create}>{renderFormFields(false)}<button className="btn-primary mt-6 w-full">{isPurchases ? 'Save purchase bill' : 'Save record'}</button></form> : modal === 'edit' ? <form onSubmit={saveEdit}>{renderFormFields(true)}<button className="btn-primary mt-6 w-full">{isPurchases ? 'Update purchase bill' : statusOnly ? 'Update bill status' : 'Update record'}</button></form> : <div className="space-y-3">{displayColumns.map((c, i) => <div key={c} className="flex justify-between border-b border-slate-100 pb-2 text-sm"><span className="text-slate-500">{c}</span><b>{detail[i] || '—'}</b></div>)}</div>}
        </div>
      </div>}
    </div>
  )
}
