import { useEffect, useState } from 'react'
import { api } from '../api'
import TableScreen from './TableScreen'

type ProductRecord = { id: number; values: string[] }

function ProductStock() {
  const [products, setProducts] = useState<ProductRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    api.listEntity('products')
      .then(setProducts)
      .catch(e => setError(e instanceof Error ? e.message : 'Unable to load product stock'))
      .finally(() => setLoading(false))
  }, [])

  return <section className="card overflow-hidden">
    <div className="border-b border-slate-100 p-5">
      <h2 className="font-bold text-slate-900">Finished product stock</h2>
      <p className="text-xs text-slate-500">This is finished product stock. Increasing stock for a tracked product records production and consumes its linked Inventory recipe; orders deduct finished goods at Ready. Make-to-order recipes consume materials when orders enter Printing.</p>
    </div>
    {error && <div role="alert" className="bg-red-50 px-5 py-3 text-sm text-red-700">{error}</div>}
    <div className="overflow-x-auto">
      <table className="w-full min-w-[600px] border-separate border-spacing-0">
        <thead className="table-head"><tr>{['Product', 'SKU', 'Unit', 'Finished stock', 'Stock mode'].map(column => <th key={column} className="whitespace-nowrap px-4 py-3">{column}</th>)}</tr></thead>
        <tbody>
          {loading
            ? <tr><td colSpan={5} className="px-5 py-8 text-center text-sm text-slate-400">Loading products...</td></tr>
            : products.length === 0
              ? <tr><td colSpan={5} className="px-5 py-8 text-center text-sm text-slate-400">No products found. Add products in the Products tab.</td></tr>
              : products.map(product => <tr key={product.id} className="border-t border-slate-100">
                <td className="px-4 py-3 text-sm">{product.values[0]}</td>
                <td className="px-4 py-3 text-sm">{product.values[1]}</td>
                <td className="px-4 py-3 text-sm">{product.values[3]}</td>
                <td className="px-4 py-3 text-sm">{product.values[7] === 'Yes' ? Number(product.values[8] || 0).toLocaleString() : '—'}</td>
                <td className="px-4 py-3 text-sm">{product.values[7] === 'Yes' ? 'Stocked' : 'Make-to-order'}</td>
              </tr>)}
        </tbody>
      </table>
    </div>
  </section>
}

export default function Inventory() {
  return <div className="space-y-5">
    <ProductStock />
    <p className="text-sm text-slate-500">For roll materials, choose Unit: roll and enter the length and length unit. Products calculate material cost per ft, in, or other selected length unit. Increasing stock on a tracked product consumes its linked Inventory recipe as production; make-to-order recipes are consumed when the order enters Printing.</p>
    <TableScreen
      readOnly
      title="Inventory / Stock"
      columns={['Item', 'Unit', 'On hand', 'Value', 'Reorder', 'Status']}
      rows={[]}
      formOnlyColumns={['Length per roll', 'Length unit']}
      selectOptions={{
        Unit: ['roll', 'pcs', 'sheet', 'ft', 'kg', 'litre', 'box'],
        'Length unit': ['ft', 'in', 'yd', 'm', 'cm', 'mm'],
        Status: ['OK', 'Low stock'],
      }}
      inputExamples={{
        Item: 'e.g. item name',
        Unit: 'e.g. roll',
        'On hand': 'e.g. 12',
        Value: 'e.g. 18000',
        Reorder: 'e.g. 5',
        'Length per roll': 'e.g. 100',
        Status: 'e.g. OK',
      }}
      inputHints={{
        Item: 'Enter the inventory item name',
        Unit: 'Select the measurement unit for the item',
        'On hand': 'Enter the quantity in the selected unit; for rolls, enter the number of rolls',
        Value: 'Enter the total inventory value in rupees, without the Rs prefix',
        Reorder: 'Enter the quantity that triggers a low-stock warning',
        'Length per roll': 'Enter the length contained in each roll',
        Status: 'Select the current stock status',
      }}
      inputTypes={{ 'On hand': 'number', Value: 'number', Reorder: 'number', 'Length per roll': 'number' }}
    />
  </div>
}
