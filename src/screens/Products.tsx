import TableScreen from './TableScreen'

export default function Products() {
  return <TableScreen
    allowDelete
    title="Products"
    columns={['Product', 'SKU', 'Category', 'Unit', 'Cost price', 'Selling price', 'Status', 'Track stock', 'Stock on hand', 'Materials']}
    rows={[]}
    selectOptions={{
      Category: ['Printing', 'Design', 'Accessories', 'Other'],
      Unit: ['pcs', 'roll', 'sheet', 'ft', 'kg', 'litre', 'box', 'service'],
      Status: ['Active', 'Inactive'],
      'Track stock': ['Yes', 'No'],
    }}
    inputTypes={{ 'Cost price': 'number', 'Selling price': 'number', 'Stock on hand': 'number' }}
    inputExamples={{
      Product: 'e.g. product or service name',
      SKU: 'e.g. product code',
      Category: 'e.g. Printing',
      Unit: 'e.g. sq ft',
      'Cost price': 'e.g. 80',
      'Selling price': 'e.g. 120',
      Status: 'e.g. Active',
      'Track stock': 'e.g. Yes',
      'Stock on hand': 'e.g. 25',
    }}
    inputHints={{
      Product: 'Enter the product or service name',
      SKU: 'Enter a unique stock keeping code',
      Category: 'Select the product category',
      Unit: 'Select how this product is measured or sold',
      'Cost price': 'Enter a manual cost only when no materials are attached; otherwise this is calculated from material quantities and unit costs',
      'Selling price': 'Enter the selling price per unit in rupees',
      Status: 'Select whether this product is available for sale',
      'Track stock': 'Yes tracks finished products and deducts them at Ready. Increasing its stock on hand is production and consumes linked Inventory materials. No makes the product to order and deducts those materials at Printing.',
      'Stock on hand': 'Finished quantity on hand; increasing it for a tracked product records production and consumes its linked Inventory recipe. Existing stock is preserved when other fields are edited.',
    }}
  />
}
