import type { ComponentType } from 'react'
import type { Screen } from './types'
import Dashboard from './Dashboard'
import Orders from './Orders'
import NewOrder from './NewOrder'
import Billing from './Billing'
import Payments from './Payments'
import Udharo from './Udharo'
import Customers from './Customers'
import Purchases from './Purchases'
import Sales from './Sales'
import Products from './Products'
import Inventory from './Inventory'
import Expenses from './Expenses'
import Vendors from './Vendors'
import Partners from './Partners'
import Staff from './Staff'
import Attendance from './Attendance'
import Reports from './Reports'
import Import from './Import'
import Backup from './Backup'
import Settings from './Settings'
import UsersRoles from './UsersRoles'
import AuditLog from './AuditLog'
import SyncStatus from './SyncStatus'
import DailyClosing from './DailyClosing'

export type ScreenProps={onNavigate:(screen:Screen)=>void}

export const screenComponents: Record<Screen, ComponentType<ScreenProps>> = {
  Dashboard, Orders, 'New Order': NewOrder, Billing, Payments, Udharo,
  Customers, Purchases, Sales, Products, Inventory, Expenses, Vendors, Partners,
  Staff, Attendance, Reports, Import, Backup, Settings,
  'Users & Roles': UsersRoles, 'Audit Log': AuditLog,
  'Sync Status': SyncStatus, 'Daily Closing': DailyClosing,
}

export type { Screen }
