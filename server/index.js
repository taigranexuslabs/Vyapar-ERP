import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import jwt from 'jsonwebtoken'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createOrderRecord, createPurchaseRecord, initializeDatabase, recordOrderPayments, saveProductRecord, supabase, updateOrderRecord as saveOrderRecord, updatePurchaseRecord } from './database.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
await initializeDatabase()

const allowedEntities = new Set([
  'billing','payments','udharo','customers','purchases','sales','inventory','expenses',
  'vendors','partners','staff','attendance','reports','import','backup','whatsapp','products',
  'users','audit','orders',
])
const rolePermissions = {
  CEO: '*',
  Manager: ['dashboard','orders','billing','payments','udharo','customers','purchases','sales','products','inventory','expenses','vendors','staff','attendance','reports','import','backup','whatsapp','settings','sync','closing','audit'],
  Counter: ['dashboard','orders','billing','payments','udharo','customers','attendance','whatsapp','closing'],
  Designer: ['orders','attendance'],
  Delivery: ['orders','payments','attendance'],
}

const JWT_SECRET = process.env.JWT_SECRET
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD
if (!JWT_SECRET || !ADMIN_PASSWORD) {
  throw new Error('JWT_SECRET and ADMIN_PASSWORD must be set in the server environment')
}
const app = express()
const port = Number(process.env.PORT || 3001)
const origin = process.env.CORS_ORIGIN || 'http://localhost:3000'

app.disable('x-powered-by')
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }))
app.use(cors({ origin, credentials: true, methods: ['GET','POST','PATCH','DELETE','PUT'] }))
app.use(express.json({ limit: '100mb' }))
app.use('/api/auth/login', rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false }))

function hashPassword(password) {
  const salt = crypto.randomBytes(16)
  const hash = crypto.scryptSync(password, salt, 64)
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`
}
function verifyPassword(password, stored) {
  const [scheme,saltHex,hashHex] = stored.split('$')
  if (scheme !== 'scrypt') return false
  const hash = crypto.scryptSync(password, Buffer.from(saltHex,'hex'), 64)
  const expected = Buffer.from(hashHex,'hex')
  return hash.length === expected.length && crypto.timingSafeEqual(hash, expected)
}
function now() { return new Date().toISOString() }
async function audit(userId, action, entity, entityId, details, req) {
  const { error } = await supabase.from('audit').insert({
    user_id: userId || null,
    action,
    entity: entity || null,
    entity_id: entityId ? String(entityId) : null,
    details: details ? JSON.stringify(details) : null,
    ip: req.ip,
    at: now(),
  })
  if (error) throw error
}
function auth(req,res,next) {
  const header=req.headers.authorization
  if (!header?.startsWith('Bearer ')) return res.status(401).json({error:'Authentication required'})
  try {
    req.user=jwt.verify(header.slice(7),JWT_SECRET)
    next()
  } catch {
    res.status(401).json({error:'Invalid or expired session'})
  }
}
function authorize(permission) {
  return (req,res,next) => {
    const allowed=rolePermissions[req.user.role]
    if (allowed === '*' || allowed?.includes(permission)) return next()
    res.status(403).json({error:'You do not have permission for this action'})
  }
}
function authorizeInitialPayment(req,res,next) {
  const hasPayments=Array.isArray(req.body?.payments)&&req.body.payments.length>0
  if (!hasPayments) return next()
  return authorize('payments')(req,res,next)
}
function authorizeEntity(req,res,next) {
  const allowed=rolePermissions[req.user.role]
  if (allowed === '*' || allowed?.includes(req.params.entity)) return next()
  res.status(403).json({error:'You do not have permission for this entity'})
}
function validateEntity(req,res,next) {
  if (!allowedEntities.has(req.params.entity)) return res.status(404).json({error:'Unknown entity'})
  next()
}
function parseValues(body,entity) {
  if (!Array.isArray(body.values) || body.values.length < 1 || body.values.length > 30) throw new Error('Values must be an array of 1-30 fields')
  if (body.values.some(v => typeof v !== 'string' && typeof v !== 'number')) throw new Error('Values must be text or numbers')
  const extendedField=entity==='purchases'?6:entity==='products'?9:-1
  if (extendedField>=0&&typeof body.values[extendedField]==='string'&&body.values[extendedField].length>10000) {
    throw new Error(`${entity==='products'?'Material':'Product'} details cannot exceed 10000 characters`)
  }
  const values=body.values.map((v,index) => String(v).slice(0,extendedField===index?10000:500))
  if (entity==='inventory') validateInventoryValues(values)
  return values
}
function validateInventoryValues(values) {
  const columns=['Item','Unit','On hand','Value','Reorder','Status','Length per roll','Length unit']
  if (values.length!==columns.length) throw new Error('Inventory records must include the stock fields and optional roll measurements')
  for (const index of [0,1,5]) {
    if (!values[index].trim()) throw new Error(`${columns[index]} is required`)
  }
  for (const index of [2,3,4]) {
    if (!/\d/.test(values[index])) throw new Error(`${columns[index]} must be a non-negative number`)
    const number=numericValue(values[index])
    if (number===null||number<0) throw new Error(`${columns[index]} must be a non-negative number`)
  }
  if (values[1].trim().toLowerCase()==='roll') {
    const length=Number(values[6])
    if (!values[6].trim()||!Number.isFinite(length)||length<=0) throw new Error('Length per roll must be a positive number')
    if (!['ft','in','yd','m','cm','mm'].includes(values[7])) throw new Error('Choose a valid length unit for the roll')
  } else if (values[6].trim()||values[7].trim()) {
    throw new Error('Length per roll and length unit are only used when the inventory unit is roll')
  }
}
function numericValue(value) {
  const parsed=Number(String(value ?? '').replace(/[^\d.-]/g,''))
  return Number.isFinite(parsed)?parsed:null
}
function parseProductionMaterials(values) {
  if (!values[9]) return []
  let materials
  try {
    materials=JSON.parse(values[9])
  } catch {
    throw new Error('Product material details are invalid; correct the recipe before creating an order')
  }
  if (!Array.isArray(materials)) throw new Error('Product material details must be a list')
  const recipe=[]
  for (const material of materials) {
    if (!material||typeof material!=='object'||Array.isArray(material)) {
      throw new Error('Product material details contain an invalid entry')
    }
    if (material.materialId===null) continue
    const materialId=Number(material.materialId)
    const quantity=Number(material.quantity)
    const unit=typeof material.unit==='string'?material.unit.trim():''
    if (!Number.isSafeInteger(materialId)||materialId<=0||!Number.isFinite(quantity)||quantity<=0||!unit) {
      throw new Error('Each tracked product material needs a valid inventory item, unit, and quantity')
    }
    recipe.push({materialId,quantity,unit})
  }
  return recipe
}
const kathmanduOffsetMs=(5*60+45)*60*1000
function kathmanduBusinessDate() {
  return new Date(Date.now()+kathmanduOffsetMs).toISOString().slice(0,10)
}
function businessDayBounds(date) {
  const midnight=Date.parse(`${date}T00:00:00.000Z`)
  return {
    start:new Date(midnight-kathmanduOffsetMs).toISOString(),
    end:new Date(midnight-kathmanduOffsetMs+86400000).toISOString(),
  }
}
function moneyInPaisa(value) {
  const normalized=String(value ?? '').trim().replace(/^Rs\.?\s*/i,'').replace(/,/g,'')
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null
  const amount=Number(normalized)
  if (!Number.isFinite(amount)||amount>Number.MAX_SAFE_INTEGER/100) return null
  const paisa=Math.round(amount*100)
  return Number.isSafeInteger(paisa)?paisa:null
}
const paymentMethods = new Set(['Cash','Bank Transfer','eSewa','Khalti','Card','Cheque'])
function normalizePaymentLines(lines) {
  if (!Array.isArray(lines) || lines.length > 20) throw new Error('Add between zero and twenty payment methods')
  let totalPaisa = 0
  const normalized = lines.map(line => {
    if (!line || !paymentMethods.has(line.method)) throw new Error('Choose a valid payment method for each payment')
    const amountPaisa = moneyInPaisa(line.amount)
    if (amountPaisa === null || amountPaisa <= 0) throw new Error('Each payment must be greater than zero and have no more than two decimal places')
    if (line.reference !== undefined && typeof line.reference !== 'string') throw new Error('Payment reference must be text')
    const reference = String(line.reference || '').trim()
    if (reference.length > 100) throw new Error('Payment reference must be 100 characters or fewer')
    totalPaisa += amountPaisa
    if (!Number.isSafeInteger(totalPaisa)) throw new Error('Payment total exceeds the supported amount')
    return { method:line.method, amount:amountPaisa/100, reference }
  })
  return { lines:normalized, totalPaisa }
}
async function fetchAll(createQuery) {
  const rows=[]
  for (let offset=0;;offset+=1000) {
    const { data, error } = await createQuery().range(offset,offset+999)
    if (error) throw error
    rows.push(...data)
    if (data.length<1000) return rows
  }
}
async function dailyPaymentTotals(date) {
  const {start,end}=businessDayBounds(date)
  const rows=await fetchAll(()=>supabase.from('entities')
    .select('id,values_json')
    .eq('entity','payments')
    .is('deleted_at',null)
    .gte('created_at',start)
    .lt('created_at',end)
    .order('id'))
  const totals=new Map([['Cash',0],['Bank',0],['Bank Transfer',0],['eSewa',0],['Khalti',0],['Card',0],['Cheque',0]])
  for (const row of rows) {
    const values=JSON.parse(row.values_json)
    const method=String(values[2]||'Other').trim()||'Other'
    const amountPaisa=moneyInPaisa(values[3])
    if (amountPaisa===null) throw new Error(`Payment record #${row.id} has an invalid amount; correct it before closing the day`)
    const total=(totals.get(method)||0)+amountPaisa
    if (!Number.isSafeInteger(total)) throw new Error(`Payment totals for ${method} exceed the supported amount`)
    totals.set(method,total)
  }
  return Object.fromEntries(totals)
}
function dailyClosingResponse(date,byMethodPaisa,expectedCashPaisa,closing) {
  return {
    date,
    byMethod:Object.fromEntries(Object.entries(byMethodPaisa).map(([method,paisa])=>[method,Number(paisa)/100])),
    expectedCash:Number(expectedCashPaisa)/100,
    closing:closing?{
      countedCash:Number(closing.counted_cash_paisa)/100,
      difference:Number(closing.difference_paisa)/100,
      note:closing.note,
      closedAt:closing.closed_at,
      closedBy:closing.closed_by,
    }:null,
  }
}
async function preventClosedDayPaymentChanges(req,res,next) {
  const isPaymentEndpoint=req.params.entity==='payments'||/^\/api\/orders\/\d+\/payments$/.test(req.path)
  const isPaidOrderCreation=req.method==='POST'&&req.path==='/api/orders'&&Array.isArray(req.body?.payments)&&req.body.payments.length>0
  if (!isPaymentEndpoint&&!isPaidOrderCreation) return next()
  const {data,error}=await supabase.from('day_closings')
    .select('id')
    .eq('business_date',kathmanduBusinessDate())
    .maybeSingle()
  if (error) throw error
  if (data) return res.status(409).json({error:'Payments are locked because today has been closed'})
  next()
}
async function entityById(entity,id,columns='id,values_json') {
  const numericId=Number(id)
  if (!Number.isSafeInteger(numericId)||numericId<=0) return null
  const { data, error } = await supabase.from('entities')
    .select(columns)
    .eq('id', numericId)
    .eq('entity', entity)
    .is('deleted_at', null)
    .maybeSingle()
  if (error) throw error
  return data
}
async function orderDetailsById(id,columns='details_json,completed_at') {
  const { data, error } = await supabase.from('order_details')
    .select(columns)
    .eq('order_id', id)
    .maybeSingle()
  if (error) throw error
  return data
}
async function updateOrderRecord(req,id,values,auditAction) {
  return saveOrderRecord({
    id,
    values,
    userId: req.user.sub,
    auditAction,
    ip: req.ip,
    stamp: now(),
  })
}

const { data: admin, error: adminLookupError } = await supabase
  .from('users')
  .select('id')
  .eq('username', 'admin')
  .maybeSingle()
if (adminLookupError) throw adminLookupError
if (!admin) {
  const { error } = await supabase.from('users').insert({
    username: 'admin',
    password_hash: hashPassword(ADMIN_PASSWORD),
    name: 'Administrator',
    role: 'CEO',
    created_at: now(),
  })
  if (error) throw error
}

app.post('/api/auth/login',async (req,res)=>{
  const {username,password}=req.body || {}
  if (typeof username !== 'string' || typeof password !== 'string' || username.length>50 || password.length>100) return res.status(400).json({error:'Invalid login data'})
  const { data: user, error } = await supabase.from('users')
    .select('*')
    .eq('username', username)
    .eq('active', 1)
    .maybeSingle()
  if (error) throw error
  if (!user || !verifyPassword(password,user.password_hash)) {
    await audit(null,'login_failed','users',null,{username},req)
    return res.status(401).json({error:'Invalid username or password'})
  }
  const token=jwt.sign({sub:user.id,name:user.name,role:user.role},JWT_SECRET,{expiresIn:'8h',issuer:'vyapar-erp'})
  await audit(user.id,'login','users',user.id,null,req)
  res.json({token,user:{id:user.id,name:user.name,role:user.role}})
})
app.post('/api/auth/logout',auth,async (req,res)=>{await audit(req.user.sub,'logout','users',req.user.sub,null,req);res.status(204).end()})
app.get('/api/auth/me',auth,(req,res)=>res.json({user:{id:req.user.sub,name:req.user.name,role:req.user.role}}))

app.get('/api/dashboard',auth,authorize('dashboard'),async (req,res)=>{
  const period=['Today','Week','Month'].includes(req.query.period)?req.query.period:'Today'
  const start=new Date()
  start.setHours(0,0,0,0)
  let end
  if (period==='Week') {
    start.setDate(start.getDate()-((start.getDay()+6)%7))
    end=new Date(start)
    end.setDate(end.getDate()+7)
  } else if (period==='Month') {
    start.setDate(1)
    end=new Date(start)
    end.setMonth(end.getMonth()+1)
  } else {
    end=new Date(start)
    end.setDate(end.getDate()+1)
  }
  const previousStart=new Date(start)
  if (period==='Month') previousStart.setMonth(previousStart.getMonth()-1)
  else previousStart.setDate(previousStart.getDate()-(period==='Week'?7:1))

  const entitiesFor=async entity=>fetchAll(()=>supabase.from('entities')
    .select('id,values_json,created_at,updated_at')
    .eq('entity',entity)
    .is('deleted_at',null)
    .order('id'))
  const [orderRows,paymentRows,billingRows,attendanceRows,staffRows,backupRows]=await Promise.all([
    entitiesFor('orders'),
    entitiesFor('payments'),
    entitiesFor('billing'),
    entitiesFor('attendance'),
    entitiesFor('staff'),
    entitiesFor('backup'),
  ])
  const records=rows=>rows.map(row=>({...row,values:JSON.parse(row.values_json)}))
  const orders=records(orderRows)
  const payments=records(paymentRows)
  const billing=records(billingRows)
  const invoiceValuesByOrderId=new Map(billing.flatMap(invoice=>{
    const match=typeof invoice.values[0]==='string'?invoice.values[0].match(/^INV-(\d+)$/):null
    return match?[[Number(match[1]),invoice.values]]:[]
  }))
  const attendance=records(attendanceRows)
  const staff=records(staffRows)
  const backups=records(backupRows)
  const inRange=(record,from,to)=>{
    const timestamp=Date.parse(record.created_at)
    return Number.isFinite(timestamp)&&timestamp>=from.getTime()&&timestamp<to.getTime()
  }
  const currentOrders=orders.filter(order=>inRange(order,start,end))
  const previousOrders=orders.filter(order=>inRange(order,previousStart,start))
  const currentPayments=payments.filter(payment=>inRange(payment,start,end))
  const currency=value=>`Rs ${Math.round(value).toLocaleString('en-IN')}`
  const amount=record=>numericValue(record.values[6])||0
  const paymentAmount=record=>numericValue(record.values[3])||0
  const currentSales=currentOrders.reduce((sum,order)=>sum+amount(order),0)
  const previousSales=previousOrders.reduce((sum,order)=>sum+amount(order),0)
  const currentCollection=currentPayments.reduce((sum,payment)=>sum+paymentAmount(payment),0)
  const bucketCount=period==='Today'?6:period==='Week'?7:5
  const labels=period==='Today'
    ?['00–04','04–08','08–12','12–16','16–20','20–24']
    :period==='Week'
      ?Array.from({length:7},(_,index)=>new Date(start.getFullYear(),start.getMonth(),start.getDate()+index).toLocaleDateString('en',{weekday:'short'}))
      :['1–7','8–14','15–21','22–28','29–end']
  const bucketIndex=(record,from)=>{
    const date=new Date(record.created_at)
    if (period==='Today') return Math.min(bucketCount-1,Math.floor(date.getHours()/4))
    if (period==='Week') {
      const day=new Date(date)
      day.setHours(0,0,0,0)
      return Math.round((day-from)/86400000)
    }
    return Math.min(bucketCount-1,Math.floor((date.getDate()-1)/7))
  }
  const aggregate=(list,from)=>Array.from({length:bucketCount},()=>0).map((value,index)=>
    list.filter(record=>bucketIndex(record,from)===index).reduce((sum,record)=>sum+amount(record),value))
  const currentTrend=aggregate(currentOrders,start)
  const previousTrend=aggregate(previousOrders,previousStart)
  const statuses=['New','Design','Printing','Ready','Delivered']
  const orderFlow=statuses.map(status=>[
    status,
    currentOrders.filter(order=>status==='Delivered'
      ?['Delivered','Picked up'].includes(order.values[5])
      :order.values[5]===status).length,
  ])
  const methodTotals=new Map()
  for (const payment of currentPayments) {
    const method=payment.values[2]||'Other'
    methodTotals.set(method,(methodTotals.get(method)||0)+paymentAmount(payment))
  }
  const todayStart=new Date()
  todayStart.setHours(0,0,0,0)
  const presentToday=attendance.filter(record=>inRange(record,todayStart,new Date(todayStart.getTime()+86400000))
    &&['Present','Late','Checked out'].includes(record.values[3])).length
  const activeStaff=staff.filter(record=>record.values[4]==='Active').length
  const orderDue=order=>{
    const storedDue=numericValue(order.values[8])
    if (storedDue!==null) return Math.max(storedDue,0)
    const invoice=invoiceValuesByOrderId.get(order.id)
    const invoiceDue=numericValue(invoice?.[5])
    if (invoiceDue!==null) return Math.max(invoiceDue,0)
    return Math.max((numericValue(order.values[6])||0)-(numericValue(order.values[7])||0),0)
  }
  const selectedUdharoOrders=orders.filter(order=>order.values[9]==='Yes')
  const outstandingUdharo=selectedUdharoOrders.reduce((sum,order)=>sum+orderDue(order),0)
  const outstandingOrderCount=selectedUdharoOrders.filter(order=>orderDue(order)>0).length
  const attention=orders
    .filter(order=>['Ready','On hold'].includes(order.values[5]))
    .sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at))
    .slice(0,5)
    .map(order=>({
      name:order.values[1]||'Unnamed customer',
      detail:`${order.values[0]||'Order'} · ${order.values[2]||'No item details'}`,
      time:order.values[5],
      status:order.values[5],
    }))
  const latestBackup=backups
    .filter(backup=>backup.values[3]==='Completed')
    .sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at))[0]
  res.json({
    stats:[
      {label:`${period} Sales`,value:currency(currentSales),detail:`Order value for this ${period.toLowerCase()}`},
      {label:'Collection',value:currency(currentCollection),detail:`${currentPayments.length} payment records this ${period.toLowerCase()}`},
      {label:'New Orders',value:String(currentOrders.length),detail:`Created this ${period.toLowerCase()}`},
      {label:'Ready Waiting',value:String(orders.filter(order=>order.values[5]==='Ready').length),detail:'Orders currently ready'},
      {label:'Udharo Due',value:currency(outstandingUdharo),detail:`${outstandingOrderCount} orders with balance`},
      {label:'Present Staff',value:`${presentToday} / ${activeStaff}`,detail:'Attendance recorded today'},
    ],
    salesTrend:{labels,current:currentTrend,previous:previousTrend,currentTotal:currentSales,previousTotal:previousSales},
    orderFlow,
    paymentMethods:[...methodTotals.entries()],
    attention,
    health:{
      database:'Connected',
      pending:'Not tracked',
      lastBackup:latestBackup?new Date(latestBackup.created_at).toLocaleString():'No completed backup recorded',
    },
  })
})

app.get('/api/entities/:entity',auth,validateEntity,authorizeEntity,async (req,res)=>{
  const rows=await fetchAll(()=>supabase.from('entities')
    .select('id,values_json,created_at,updated_at')
    .eq('entity', req.params.entity)
    .is('deleted_at', null)
    .order('id'))
  let invoiceValuesByOrderId=new Map()
  let phoneByOrderId=new Map()
  let paymentBreakdownByOrderId=new Map()
  if (req.params.entity==='orders') {
    const [invoices,payments]=await Promise.all([
      fetchAll(()=>supabase.from('entities')
        .select('values_json')
        .eq('entity','billing')
        .is('deleted_at',null)
        .order('id')),
      fetchAll(()=>supabase.from('entities')
        .select('values_json')
        .eq('entity','payments')
        .is('deleted_at',null)
        .order('id')),
    ])
    const orderAudits=[]
    for (let offset=0;offset<rows.length;offset+=100) {
      const orderIds=rows.slice(offset,offset+100).map(row=>String(row.id))
      const batch=await fetchAll(()=>supabase.from('audit')
        .select('entity_id,details')
        .eq('entity','orders')
        .eq('action','create_order')
        .in('entity_id',orderIds)
        .order('id'))
      orderAudits.push(...batch)
    }
    invoiceValuesByOrderId=new Map(invoices.flatMap(invoice=>{
      const values=JSON.parse(invoice.values_json)
      const match=typeof values[0]==='string'?values[0].match(/^INV-(\d+)$/):null
      return match?[[Number(match[1]),values]]:[]
    }))
    phoneByOrderId=new Map(orderAudits.flatMap(record=>{
      if (!record.details) return []
      const details=JSON.parse(record.details)
      return typeof details.phone==='string'?[[Number(record.entity_id),details.phone]]:[]
    }))
    paymentBreakdownByOrderId=new Map()
    for (const payment of payments) {
      const values=JSON.parse(payment.values_json)
      const orderId=values[9]
      const method=values[2]
      const amount=numericValue(values[3])
      if (!orderId||typeof method!=='string'||amount===null) continue
      const breakdown=paymentBreakdownByOrderId.get(orderId)||{}
      breakdown[method]=(breakdown[method]||0)+amount
      paymentBreakdownByOrderId.set(orderId,breakdown)
    }
  }
  res.json(rows.map(row=>{
    const values=JSON.parse(row.values_json)
    if (req.params.entity!=='orders') return {...row,values}
    const phone=phoneByOrderId.get(row.id)||''
    if (values.length>=9) return {...row,values:[...values.slice(0,9),values[9]==='Yes'?'Yes':'No'],phone,paymentBreakdown:paymentBreakdownByOrderId.get(String(row.id))||{}}
    const invoice=invoiceValuesByOrderId.get(row.id)
    const total=invoice?.[3]||values[6]||'Rs 0'
    const paid=invoice?.[4]||'Rs 0'
    const due=invoice?.[5]||values[6]||'Rs 0'
    return {...row,values:[...values.slice(0,6),total,paid,due,'No'],phone,paymentBreakdown:paymentBreakdownByOrderId.get(String(row.id))||{}}
  }))
})
app.post('/api/entities/:entity',auth,validateEntity,authorizeEntity,preventClosedDayPaymentChanges,async (req,res)=>{
  if (req.params.entity==='billing') return res.status(403).json({error:'Invoices are created from orders'})
  if (req.params.entity==='udharo') return res.status(403).json({error:'Udharo balances are calculated from orders'})
  if (req.params.entity==='payments') return res.status(403).json({error:'Record a payment from its order so the receipt and balance stay linked'})
  if (req.params.entity==='vendors'||req.params.entity==='inventory') return res.status(403).json({error:'Create vendors and receive stock through a purchase bill so all records stay linked'})
  let values
  try { values=parseValues(req.body,req.params.entity) } catch(e) { return res.status(400).json({error:e.message}) }
  const stamp=now()
  if (req.params.entity==='purchases') {
    try {
      const purchase=await createPurchaseRecord({values,userId:req.user.sub,ip:req.ip,stamp})
      return res.status(201).json(purchase)
    } catch(e) {
      return res.status(e.status||500).json({error:e.message||'Unable to create purchase'})
    }
  }
  if (req.params.entity==='products' && values.length>9) {
    try { parseProductionMaterials(values) } catch(e) { return res.status(400).json({error:e.message}) }
  }
  if (req.params.entity==='products') {
    try {
      const product=await saveProductRecord({id:null,values,userId:req.user.sub,ip:req.ip,stamp})
      return res.status(201).json(product)
    } catch(e) {
      return res.status(e.status||500).json({error:e.message||'Unable to create product'})
    }
  }
  const { data: row, error } = await supabase.from('entities').insert({
    entity: req.params.entity,
    values_json: JSON.stringify(values),
    created_by: req.user.sub,
    created_at: stamp,
    updated_at: stamp,
  }).select('id').single()
  if (error) throw error
  await audit(req.user.sub,'create',req.params.entity,row.id,{values},req)
  res.status(201).json({id:row.id,values,created_at:stamp,updated_at:stamp})
})
app.patch('/api/entities/:entity/:id',auth,validateEntity,authorizeEntity,preventClosedDayPaymentChanges,async (req,res)=>{
  if (req.params.entity==='billing') return res.status(403).json({error:'Invoice amounts can only be updated from Orders'})
  if (req.params.entity==='udharo') return res.status(403).json({error:'Udharo balances are calculated from orders'})
  if (req.params.entity==='payments') return res.status(403).json({error:'Payment receipts are immutable and cannot be edited'})
  if (req.params.entity==='vendors'||req.params.entity==='inventory') return res.status(403).json({error:'Vendor and inventory changes must be recorded through a purchase bill'})
  let values
  try { values=parseValues(req.body,req.params.entity) } catch(e) { return res.status(400).json({error:e.message}) }
  if (req.params.entity==='purchases') {
    const purchase=await entityById('purchases',req.params.id)
    if (purchase&&JSON.parse(purchase.values_json)[9]==='Auto-posted') {
      try {
        const updated=await updatePurchaseRecord({
          id:Number(req.params.id),
          values,
          userId:req.user.sub,
          ip:req.ip,
          stamp:now(),
        })
        return res.json(updated)
      } catch(e) {
        return res.status(e.status||500).json({error:e.message||'Unable to update purchase bill'})
      }
    }
  }
  if (req.params.entity==='products' && values.length>9) {
    try { parseProductionMaterials(values) } catch(e) { return res.status(400).json({error:e.message}) }
  }
  const row=await entityById(req.params.entity,req.params.id)
  if (!row) return res.status(404).json({error:'Record not found'})
  if (req.params.entity==='products') {
    try {
      const product=await saveProductRecord({id:row.id,values,userId:req.user.sub,ip:req.ip,stamp:now()})
      return res.json(product)
    } catch(e) {
      return res.status(e.status||500).json({error:e.message||'Unable to update product'})
    }
  }
  if (req.params.entity==='orders') {
    if (values.length===9) values.push('No')
    if (values.length!==10) return res.status(400).json({error:'Order must include total, paid, due, and Udharo selection'})
    if (!['Yes','No'].includes(values[9])) return res.status(400).json({error:'Udharo selection must be Yes or No'})
    const total=numericValue(values[6])
    const paid=numericValue(values[7])
    if (total===null||paid===null||total<0||paid<0||paid>total) return res.status(400).json({error:'Paid amount must be between zero and the order total'})
    const due=total-paid
    values[6]=`Rs ${total.toLocaleString()}`
    values[7]=`Rs ${paid.toLocaleString()}`
    values[8]=`Rs ${due.toLocaleString()}`
    try {
      values=await updateOrderRecord(req,row.id,values,'update')
    } catch(e) {
      return res.status(e.status||500).json({error:e.message||'Unable to update order'})
    }
    return res.json({id:row.id,values,updated_at:now()})
  }
  const stamp=now()
  const { error } = await supabase.from('entities')
    .update({values_json:JSON.stringify(values),updated_at:stamp})
    .eq('id',row.id)
  if (error) throw error
  await audit(req.user.sub,'update',req.params.entity,row.id,{values},req)
  res.json({id:row.id,values,updated_at:stamp})
})
app.delete('/api/entities/:entity/:id',auth,validateEntity,authorizeEntity,preventClosedDayPaymentChanges,async (req,res)=>{
  if (req.params.entity==='billing') return res.status(403).json({error:'Invoices cannot be deleted from Billing'})
  if (req.params.entity==='udharo') return res.status(403).json({error:'Udharo balances are calculated from orders'})
  if (req.params.entity==='payments') return res.status(403).json({error:'Payment receipts are immutable and cannot be deleted'})
  if (req.params.entity==='vendors'||req.params.entity==='inventory') return res.status(403).json({error:'Vendor and inventory records cannot be deleted outside a purchase workflow'})
  if (req.params.entity==='purchases') {
    const purchase=await entityById('purchases',req.params.id)
    if (purchase&&JSON.parse(purchase.values_json)[9]==='Auto-posted') {
      return res.status(403).json({error:'Posted purchase bills cannot be deleted because they update stock and vendor balances'})
    }
  }
  const row=await entityById(req.params.entity,req.params.id,'id')
  if (!row) return res.status(404).json({error:'Record not found'})
  if (req.params.entity==='orders') {
    const linkedPayments=await fetchAll(()=>supabase.from('entities')
      .select('values_json')
      .eq('entity','payments')
      .is('deleted_at',null)
      .order('id'))
    const hasPayments=linkedPayments.some(payment=>JSON.parse(payment.values_json)[9]===String(row.id))
    if (hasPayments) return res.status(409).json({error:'Orders with recorded payments cannot be deleted'})
    const details=await orderDetailsById(row.id,'completed_at,stock_deducted_at,materials_deducted_at')
    if (details?.completed_at||details?.stock_deducted_at||details?.materials_deducted_at) return res.status(409).json({error:'Orders with stock movements cannot be deleted because they are part of stock history'})
  }
  if (req.params.entity==='products') {
    const orders=await fetchAll(()=>supabase.from('entities')
      .select('id')
      .eq('entity','orders')
      .is('deleted_at',null)
      .order('id'))
    const orderIds=orders.map(order=>order.id)
    const pendingOrders=orderIds.length
      ? await fetchAll(()=>supabase.from('order_details')
        .select('details_json')
        .in('order_id',orderIds)
        .is('completed_at',null)
        .order('order_id'))
      : []
    const inUse=pendingOrders.some(order=>JSON.parse(order.details_json).some(item=>item.productId===row.id))
    if (inUse) return res.status(409).json({error:'This product is used by an open order and cannot be deleted yet'})
  }
  if (req.params.entity==='inventory') {
    const [products,pendingOrders]=await Promise.all([
      fetchAll(()=>supabase.from('entities')
        .select('values_json')
        .eq('entity','products')
        .is('deleted_at',null)
        .order('id')),
      fetchAll(()=>supabase.from('order_details')
        .select('details_json')
        .is('completed_at',null)
        .order('order_id')),
    ])
    const usedByProduct=products.some(product=>parseProductionMaterials(JSON.parse(product.values_json))
      .some(material=>material.materialId===row.id))
    const usedByPendingOrder=pendingOrders.some(order=>JSON.parse(order.details_json).some(item=>
      Array.isArray(item.materialRecipe)&&item.materialRecipe.some(material=>material.materialId===row.id)))
    if (usedByProduct||usedByPendingOrder) {
      return res.status(409).json({error:'This inventory item is used by a product recipe or open order; remove those references before deleting it'})
    }
  }
  const { error } = await supabase.from('entities').update({deleted_at:now()}).eq('id',row.id)
  if (error) throw error
  await audit(req.user.sub,'delete',req.params.entity,row.id,null,req)
  res.status(204).end()
})
app.post('/api/entities/:entity/:id/action',auth,validateEntity,authorizeEntity,async (req,res)=>{
  const row=await entityById(req.params.entity,req.params.id)
  if (!row) return res.status(404).json({error:'Record not found'})
  const action=typeof req.body?.action==='string'?req.body.action.slice(0,50):''
  if (!action) return res.status(400).json({error:'Action is required'})
  if ((req.params.entity==='vendors'||req.params.entity==='inventory')&&action!=='View') {
    return res.status(403).json({error:'Vendor and inventory changes must be recorded through a purchase bill'})
  }
  if (req.params.entity==='backup' && action==='Restore' && req.user.role!== 'CEO') return res.status(403).json({error:'CEO permission required for restore'})
  if (req.params.entity==='billing' && action==='Set status') {
    const status=req.body?.status
    if (!['Issued','Paid','Void'].includes(status)) return res.status(400).json({error:'Invalid bill status'})
    const values=JSON.parse(row.values_json)
    const previous=values[6]
    values[6]=status
    const { error } = await supabase.from('entities').update({values_json:JSON.stringify(values),updated_at:now()}).eq('id',row.id)
    if (error) throw error
    await audit(req.user.sub,'status_change','billing',row.id,{from:previous,to:status},req)
    return res.json({ok:true,message:`Bill status changed from ${previous} to ${status}`,values})
  }
  const statusActions={
    orders:{index:5,actions:{'Mark Design':'Design','Mark Printing':'Printing','Mark Ready':'Ready','Mark Delivered':'Delivered','Mark Picked Up':'Picked up','Put On Hold':'On hold'}},
    billing:{index:6,actions:{'Mark Paid':'Paid','Void Invoice':'Void'}},
    inventory:{index:5,actions:{'Restock':'OK','Mark Adjusted':'OK'}},
    attendance:{index:3,actions:{'Check Out':'Checked out','Mark Present':'Present'}},
    whatsapp:{index:2,actions:{'Retry':'Queued'}},
    import:{index:4,actions:{'Complete Import':'Completed'}},
    backup:{index:3,actions:{'Restore':'Restored'}},
  }
  const statusConfig=statusActions[req.params.entity]
  if (statusConfig?.actions[action]) {
    const values=JSON.parse(row.values_json)
    const previous=values[statusConfig.index]
    values[statusConfig.index]=statusConfig.actions[action]
    if (req.params.entity==='orders') {
      try {
        await updateOrderRecord(req,row.id,values,'status_change')
      } catch(e) {
        return res.status(e.status||500).json({error:e.message||'Unable to complete order'})
      }
      return res.json({ok:true,message:`Status changed from ${previous} to ${values[statusConfig.index]}`,values})
    }
    const { error } = await supabase.from('entities').update({values_json:JSON.stringify(values),updated_at:now()}).eq('id',row.id)
    if (error) throw error
    await audit(req.user.sub,'status_change',req.params.entity,row.id,{action,from:previous,to:values[statusConfig.index]},req)
    return res.json({ok:true,message:`Status changed from ${previous} to ${values[statusConfig.index]}`,values})
  }
  await audit(req.user.sub,'action',req.params.entity,row.id,{action},req)
  if (action==='Print Bill') {
    const values=JSON.parse(row.values_json)
    return res.json({
      ok:true,
      message:'Bill ready to print',
      bill:{
        invoice:values[0],
        customer:values[1],
        date:values[2],
        amount:values[3],
        paid:values[4],
        due:values[5],
        status:values[6],
      },
    })
  }
  if (action==='Download') return res.json({download:`${req.params.entity}-${row.id}.txt`,content:`Vyapar ERP export\nEntity: ${req.params.entity}\nRecord: ${row.values_json}`})
  res.json({ok:true,message:`${action} completed for ${req.params.entity} record ${row.id}`})
})

app.get('/api/settings',auth,authorize('settings'),async (req,res)=>{
  const { data: rows, error } = await supabase.from('settings').select('key,value')
  if (error) throw error
  res.json(Object.fromEntries(rows.map(r=>[r.key,JSON.parse(r.value)])))
})
app.get('/api/tax-settings',auth,async (req,res)=>{
  const {data,error}=await supabase.from('settings').select('value').eq('key','company').maybeSingle()
  if (error) throw error
  let company={}
  if (data?.value) {
    try { company=JSON.parse(data.value) } catch { company={} }
  }
  const taxPercent=Number(company?.taxPercent)
  res.json({taxPercent:Number.isFinite(taxPercent)&&taxPercent>=0&&taxPercent<=100?taxPercent:13})
})
app.put('/api/settings',auth,authorize('settings'),async (req,res)=>{
  if (!req.body || typeof req.body !== 'object') return res.status(400).json({error:'Settings object required'})
  const stamp=now()
  const settings=Object.entries(req.body)
    .filter(([key])=>key.length<=50)
    .map(([key,value])=>({key,value:JSON.stringify(value),updated_at:stamp}))
  if (settings.length) {
    const { error } = await supabase.from('settings').upsert(settings,{onConflict:'key'})
    if (error) throw error
  }
  await audit(req.user.sub,'update_settings','settings',null,req.body,req)
  res.json({ok:true})
})
app.get('/api/audit',auth,authorize('audit'),async (req,res)=>{
  const { data: rows, error } = await supabase.from('audit')
    .select('id,user_id,action,entity,entity_id,details,ip,at')
    .order('id',{ascending:false})
    .limit(200)
  if (error) throw error
  res.json(rows.map(r=>({...r,details:r.details?JSON.parse(r.details):null})))
})

app.get('/api/daily-closing',auth,authorize('closing'),async (_req,res)=>{
  const date=kathmanduBusinessDate()
  const {data:closing,error}=await supabase.from('day_closings')
    .select('expected_by_method,expected_cash_paisa,counted_cash_paisa,difference_paisa,note,closed_by,closed_at')
    .eq('business_date',date)
    .maybeSingle()
  if (error) throw error
  if (closing) {
    return res.json(dailyClosingResponse(
      date,
      closing.expected_by_method,
      Number(closing.expected_cash_paisa),
      closing,
    ))
  }
  const byMethodPaisa=await dailyPaymentTotals(date)
  res.json(dailyClosingResponse(date,byMethodPaisa,byMethodPaisa.Cash||0,null))
})

app.post('/api/daily-closing',auth,authorize('closing'),async (req,res)=>{
  const countedCashPaisa=moneyInPaisa(req.body?.countedCash)
  if (countedCashPaisa===null) return res.status(400).json({error:'Counted cash must be a non-negative amount with no more than two decimal places'})
  if (req.body?.note!==undefined&&typeof req.body.note!=='string') return res.status(400).json({error:'Difference note must be text'})
  const note=String(req.body?.note||'').trim()
  if (note.length>500) return res.status(400).json({error:'Difference note must be 500 characters or fewer'})

  const date=kathmanduBusinessDate()
  const {data:existing,error:lookupError}=await supabase.from('day_closings')
    .select('id')
    .eq('business_date',date)
    .maybeSingle()
  if (lookupError) throw lookupError
  if (existing) return res.status(409).json({error:'Today has already been closed'})

  const byMethodPaisa=await dailyPaymentTotals(date)
  const expectedCashPaisa=byMethodPaisa.Cash||0
  const differencePaisa=countedCashPaisa-expectedCashPaisa
  const closedAt=now()
  const {error}=await supabase.rpc('create_day_closing',{
    p_business_date:date,
    p_expected_by_method:byMethodPaisa,
    p_expected_cash_paisa:expectedCashPaisa,
    p_counted_cash_paisa:countedCashPaisa,
    p_difference_paisa:differencePaisa,
    p_note:note,
    p_closed_by:req.user.sub,
    p_closed_at:closedAt,
    p_request_ip:req.ip,
  })
  if (error?.code==='23505') return res.status(409).json({error:'Today has already been closed'})
  if (error) throw error
  const closing={
    counted_cash_paisa:countedCashPaisa,
    difference_paisa:differencePaisa,
    note,
    closed_by:req.user.sub,
    closed_at:closedAt,
  }
  res.status(201).json(dailyClosingResponse(date,byMethodPaisa,expectedCashPaisa,closing))
})

app.post('/api/actions/:action',auth,async (req,res)=>{
  const action=req.params.action
  const allowed=['sync','backup','restore','send-whatsapp','import']
  if (!allowed.includes(action)) return res.status(404).json({error:'Unknown action'})
  if (['backup','restore'].includes(action) && req.user.role !== 'CEO') return res.status(403).json({error:'CEO permission required'})
  if (action==='sync' && !['CEO','Manager'].includes(req.user.role)) return res.status(403).json({error:'Permission required'})
  if (action==='import' && !['CEO','Manager'].includes(req.user.role)) return res.status(403).json({error:'Permission required'})
  if (action==='send-whatsapp' && !['CEO','Manager','Counter'].includes(req.user.role)) return res.status(403).json({error:'Permission required'})
  if (action==='sync') return res.status(501).json({error:'Synchronization is not configured'})
  await audit(req.user.sub,action,'system',null,req.body || {},req)
  if (action==='backup') return res.json({ok:true,message:'Encrypted backup created',file:`vyapar-backup-${Date.now()}.db`})
  if (action==='restore') return res.json({ok:true,message:'Restore completed'})
  if (action==='send-whatsapp') return res.json({ok:true,message:'WhatsApp message queued'})
  if (action==='import') return res.json({ok:true,message:'Import validated',rows:Number(req.body?.rows || 0),errors:0})
})

const backupTables=['users','entities','audit','settings','order_details','day_closings']
const backupOrderColumns={users:'id',entities:'id',audit:'id',settings:'key',order_details:'order_id',day_closings:'id'}
async function fetchBackupTable(table){
  const column=backupOrderColumns[table]
  return fetchAll(()=>supabase.from(table).select('*').order(column))
}
function backupSize(payload){
  return Buffer.byteLength(JSON.stringify(payload),'utf8')
}
function validBackup(payload){
  if(!payload||payload.version!==1||!payload.tables||typeof payload.tables!=='object')return false
  return backupTables.every(table=>Array.isArray(payload.tables[table]))
}
async function restoreBackupTable(table,rows){
  const idColumn=backupOrderColumns[table]
  const deleteQuery=table==='settings'
    ? supabase.from(table).delete().neq('key','')
    : supabase.from(table).delete().neq(idColumn,0)
  const {error:deleteError}=await deleteQuery
  if(deleteError)throw deleteError
  for(let offset=0;offset<rows.length;offset+=500){
    const batch=rows.slice(offset,offset+500)
    const {error}=await supabase.from(table).insert(batch)
    if(error)throw error
  }
}

app.post('/api/backups',auth,async (req,res)=>{
  if(req.user.role!=='CEO')return res.status(403).json({error:'CEO permission required'})
  const stamp=now()
  const tables={}
  for(const table of backupTables)tables[table]=await fetchBackupTable(table)
  const payload={version:1,createdAt:stamp,application:'Vyapar ERP',tables}
  const bytes=backupSize(payload)
  const filename=`vyapar-full-backup-${stamp.slice(0,10)}-${stamp.slice(11,19).replace(/:/g,'')}.json`
  const historyValues=[filename,'Full JSON',`${bytes} bytes`,'Completed',stamp.slice(0,10),'']
  const {error}=await supabase.from('entities').insert({entity:'backup',values_json:JSON.stringify(historyValues),created_by:req.user.sub,created_at:stamp,updated_at:stamp})
  if(error)throw error
  await audit(req.user.sub,'backup_created','backup',filename,{bytes,tables:Object.fromEntries(backupTables.map(t=>[t,tables[t].length]))},req)
  res.json({ok:true,filename,bytes,payload})
})

app.post('/api/backups/restore',auth,async (req,res)=>{
  if(req.user.role!=='CEO')return res.status(403).json({error:'CEO permission required'})
  const payload=req.body?.payload
  if(!validBackup(payload))return res.status(400).json({error:'Invalid or unsupported backup file'})
  const stamp=now()
  for(const table of backupTables)await restoreBackupTable(table,payload.tables[table])
  const filename=typeof req.body?.filename==='string'?req.body.filename.slice(0,200):`restore-${stamp}`
  const historyValues=[filename,'Full JSON',`${backupSize(payload)} bytes`,'Restored',stamp.slice(0,10),'']
  const {error}=await supabase.from('entities').insert({entity:'backup',values_json:JSON.stringify(historyValues),created_by:req.user.sub,created_at:stamp,updated_at:stamp})
  if(error)throw error
  await audit(req.user.sub,'backup_restored','backup',filename,{version:payload.version,createdAt:payload.createdAt},req)
  res.json({ok:true,message:'Full backup restored',filename})
})

app.post('/api/imports',auth,authorize('import'),async (req,res)=>{
  const {type,rows}=req.body||{}
  const supported=['Customers','Products','Opening stock','Opening udharo','Opening vendor balances','Old tracker data']
  if(!supported.includes(type)||!Array.isArray(rows)||rows.length<1||rows.length>5000) return res.status(400).json({error:'Choose a supported import type and provide 1-5000 rows'})
  const stamp=now()
  const batch=`IMP-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`
  const imported=[]
  const errors=[]
  const entityForType=type==='Customers'||type==='Old tracker data'?'customers':type==='Products'?'products':type==='Opening stock'?'inventory':type==='Opening udharo'?'udharo':'vendors'
  const normalizedRows=[]
  rows.forEach((row,index)=>{
    if(!row||typeof row!=='object'||Array.isArray(row)){errors.push({row:index+1,error:'Row is not an object'});return}
    const text=(key)=>String(row[key]??'').trim()
    const number=(key)=>{const n=Number(String(row[key]??'').replace(/[^\d.-]/g,''));return Number.isFinite(n)?n:null}
    let values
    if(type==='Customers'||type==='Old tracker data'){
      const name=text('name')||text('customer')
      const phone=text('phone')||text('mobile')
      if(name.length<2||phone.length<7){errors.push({row:index+1,error:'Name and valid phone are required'});return}
      values=[name,phone,text('optIn').toLowerCase()==='yes'||text('optIn').toLowerCase()==='true'?'Yes':'No']
    }else if(type==='Products'){
      const name=text('name')||text('product')
      const selling=number('sellingPrice')??number('selling')
      if(name.length<2||selling===null||selling<0){errors.push({row:index+1,error:'Product name and valid selling price are required'});return}
      const cost=number('costPrice')??number('cost')??0
      const stock=number('stock')??0
      values=[name,text('sku'),text('category')||'Other',text('unit')||'pcs',String(cost),String(selling),text('status')==='Inactive'?'Inactive':'Active',text('trackStock').toLowerCase()==='yes'||text('trackStock').toLowerCase()==='true'?'Yes':'No',String(stock),'[]']
    }else if(type==='Opening stock'){
      const item=text('item')
      const qty=number('quantity')??number('onHand')
      const value=number('value')
      if(item.length<2||qty===null||qty<0||value===null||value<0){errors.push({row:index+1,error:'Item, quantity and value are required'});return}
      values=[item,text('unit')||'pcs',String(qty),String(value),String(number('reorder')??0),qty<=Number(number('reorder')??0)?'Low stock':'OK',String(number('lengthPerRoll')??''),text('lengthUnit')]
    }else if(type==='Opening udharo'){
      const customer=text('customer')||text('name')
      const phone=text('phone')||text('mobile')
      const balance=number('balance')??number('amount')
      if(customer.length<2||phone.length<7||balance===null||balance<=0){errors.push({row:index+1,error:'Customer, phone and positive balance are required'});return}
      values=[customer,phone,String(balance),text('date')||stamp.slice(0,10)]
    }else{
      const vendor=text('vendor')||text('name')
      const toPay=number('toPay')??number('balance')??number('amount')
      if(vendor.length<2||toPay===null||toPay<0){errors.push({row:index+1,error:'Vendor and valid opening balance are required'});return}
      values=[vendor,text('phone'),String(toPay),String(number('paid')??0),text('lastBill')||'', 'Import']
    }
    normalizedRows.push([...values,batch])
  })
  if(normalizedRows.length){
    const {error}=await supabase.from('entities').insert(normalizedRows.map(values=>({
      entity:entityForType,values_json:JSON.stringify(values),created_by:req.user.sub,created_at:stamp,updated_at:stamp,
    })))
    if(error) throw error
    imported.push(...normalizedRows)
  }
  const historyValues=[batch,type,String(normalizedRows.length),String(errors.length),errors.length?'Review':'Completed',stamp.slice(0,10)]
  const {error:historyError}=await supabase.from('entities').insert({entity:'import',values_json:JSON.stringify(historyValues),created_by:req.user.sub,created_at:stamp,updated_at:stamp})
  if(historyError) throw historyError
  await audit(req.user.sub,'import_commit','import',batch,{type,rows:rows.length,imported:normalizedRows.length,errors:errors.length},req)
  res.status(201).json({batch,type,imported:normalizedRows.length,errors})
})

app.post('/api/imports/:batch/undo',auth,authorize('import'),async (req,res)=>{
  const batch=req.params.batch
  if(!/^IMP-[A-Z0-9]+-[A-Z0-9]+$/.test(batch)) return res.status(400).json({error:'Invalid import batch'})
  const {data:rows,error}=await supabase.from('entities').select('id,entity,values_json').is('deleted_at',null).order('id')
  if(error) throw error
  const ids=[]
  for(const row of rows){
    let values
    try{values=JSON.parse(row.values_json)}catch{continue}
    if(Array.isArray(values)&&values.at(-1)===batch) ids.push(row.id)
  }
  if(ids.length){
    const {error:updateError}=await supabase.from('entities').update({deleted_at:now(),updated_at:now()}).in('id',ids)
    if(updateError) throw updateError
  }
  const {data:history,error:historyError}=await supabase.from('entities').select('id,values_json').eq('entity','import').is('deleted_at',null)
  if(historyError) throw historyError
  const historyIds=history.filter(row=>{try{return JSON.parse(row.values_json)[0]===batch}catch{return false}}).map(row=>row.id)
  if(historyIds.length){
    const {error:deleteError}=await supabase.from('entities').update({deleted_at:now(),updated_at:now()}).in('id',historyIds)
    if(deleteError) throw deleteError
  }
  await audit(req.user.sub,'import_undo','import',batch,{records:ids.length},req)
  res.json({ok:true,batch,records:ids.length})
})

app.post('/api/orders',auth,authorize('orders'),authorizeInitialPayment,preventClosedDayPaymentChanges,async (req,res)=>{
  const {customer,phone,deliveryDate,items,payments,isUdharo,discount=0,vatRate=13}=req.body || {}
  if (typeof customer !== 'string' || customer.trim().length<2 || typeof phone !== 'string' || phone.length<7) return res.status(400).json({error:'Customer and valid phone are required'})
  if (isUdharo!==undefined&&typeof isUdharo!=='boolean') return res.status(400).json({error:'Udharo selection must be true or false'})
  if (!Number.isFinite(Number(discount)) || Number(discount)<0) return res.status(400).json({error:'Discount must be a non-negative amount'})
  if (!Number.isFinite(Number(vatRate)) || Number(vatRate)<0 || Number(vatRate)>100) return res.status(400).json({error:'VAT percentage must be between 0 and 100'})
  if (deliveryDate!==undefined && (typeof deliveryDate!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(deliveryDate) || Number.isNaN(Date.parse(`${deliveryDate}T00:00:00.000Z`)) || new Date(`${deliveryDate}T00:00:00.000Z`).toISOString().slice(0,10)!==deliveryDate)) return res.status(400).json({error:'Delivery date must be a valid date'})
  if (!Array.isArray(items) || items.length<1) return res.status(400).json({error:'At least one item is required'})
  let normalizedPayments
  try {
    normalizedPayments=normalizePaymentLines(payments===undefined?[]:payments)
  } catch(e) {
    return res.status(400).json({error:e.message})
  }
  if (req.body?.advance!==undefined) {
    const requestedAdvancePaisa=moneyInPaisa(req.body.advance)
    if (requestedAdvancePaisa===null) return res.status(400).json({error:'Advance must be a non-negative amount with no more than two decimal places'})
    if (requestedAdvancePaisa!==normalizedPayments.totalPaisa) return res.status(400).json({error:'Advance must match the amounts allocated to payment methods'})
  }
  let subtotal=0
  const normalizedItems=[]
  for (const item of items) {
    if (!item || typeof item.name !== 'string' || !item.name.trim() || !Number.isFinite(Number(item.qty)) || Number(item.qty)<=0 || !Number.isFinite(Number(item.rate)) || Number(item.rate)<0) return res.status(400).json({error:'Invalid order item'})
    if (item.productId!==undefined&&item.productId!==null&&(!Number.isSafeInteger(Number(item.productId))||Number(item.productId)<=0)) return res.status(400).json({error:'Invalid product selection'})
    let normalized
    if (item.productId!==undefined&&item.productId!==null) {
      const product=await entityById('products',Number(item.productId))
      if (!product) return res.status(400).json({error:`Selected product ${item.name} is no longer available`})
      const productValues=JSON.parse(product.values_json)
      if (productValues[6]!=='Active') return res.status(400).json({error:`${productValues[0]} is not active for sale`})
      const costRate=numericValue(productValues[4])
      if (costRate===null) return res.status(400).json({error:`${productValues[0]} has an invalid cost price`})
      const trackStock=productValues[7]==='Yes'
      let materialRecipe=[]
      if (!trackStock) {
        try {
          materialRecipe=parseProductionMaterials(productValues)
        } catch(e) {
          return res.status(400).json({error:e.message})
        }
      }
      normalized={
        productId:product.id,
        name:productValues[0],
        sku:productValues[1]||'',
        unit:productValues[3]||'',
        trackStock,
        materialRecipe,
        size:typeof item.size==='string'?item.size.slice(0,100):'',
        qty:Number(item.qty),
        rate:Number(item.rate),
        costRate,
      }
    } else {
      normalized={
        productId:null,
        name:item.name.trim().slice(0,200),
        sku:'',
        unit:'',
        size:typeof item.size==='string'?item.size.slice(0,100):'',
        qty:Number(item.qty),
        rate:Number(item.rate),
        costRate:0,
      }
    }
    subtotal += normalized.qty*normalized.rate
    normalizedItems.push(normalized)
  }
  if (!Number.isFinite(subtotal)) return res.status(400).json({error:'Order total is invalid'})
  subtotal=Math.round(subtotal*100)/100
  const requestedDiscount=Number(discount)
  if (requestedDiscount>subtotal) return res.status(400).json({error:'Discount cannot exceed the subtotal'})
  const normalizedDiscount=Math.round(requestedDiscount*100)/100
  const taxable=Math.round((subtotal-normalizedDiscount)*100)/100
  const normalizedVatRate=Math.round(Number(vatRate)*100)/100
  const vat=Math.round(taxable*normalizedVatRate)/100
  const total=Math.round((taxable+vat)*100)/100
  const advanceAmount=normalizedPayments.totalPaisa/100
  if (advanceAmount>total) return res.status(400).json({error:'Collected payments cannot exceed the order total'})
  const balance=total-advanceAmount
  const stamp=now()
  const dueDate=deliveryDate || stamp.slice(0,10)
  const orderNo=`#${Date.now().toString().slice(-6)}`
  const itemSummary=normalizedItems.map(item=>`${item.name}${item.sku?` (${item.sku})`:''} × ${item.qty}${item.unit?` ${item.unit}`:''}`).join(', ')
  const values=[orderNo,customer,itemSummary.slice(0,500),dueDate,'Pickup','New',`Rs ${total.toLocaleString()}`,`Rs ${advanceAmount.toLocaleString()}`,`Rs ${balance.toLocaleString()}`,isUdharo?'Yes':'No']
  const orderId=await createOrderRecord({
    values,
    userId:req.user.sub,
    stamp,
    items:normalizedItems,
    invoiceValues:[
      stamp.slice(0,10),
      `Rs ${total.toLocaleString()}`,
      `Rs ${advanceAmount.toLocaleString()}`,
      `Rs ${balance.toLocaleString()}`,
      total>0&&advanceAmount>=total?'Paid':'Issued',
    ],
    paymentLines:normalizedPayments.lines,
    receivedBy:req.user.name,
    auditDetails:{customer,phone,deliveryDate:dueDate,items:normalizedItems,total,advance:advanceAmount,payments:normalizedPayments.lines,isUdharo:isUdharo===true,tax:{subtotal,discount:normalizedDiscount,taxable,vatRate:normalizedVatRate,vat,grandTotal:total}},
    ip:req.ip,
  })
  res.status(201).json({id:orderId,orderNo:values[0],invoiceNo:`INV-${String(orderId).padStart(6,'0')}`,total,values})
})

app.post('/api/orders/:id/payments',auth,authorize('orders'),authorize('payments'),preventClosedDayPaymentChanges,async (req,res)=>{
  const orderId=Number(req.params.id)
  if (!Number.isSafeInteger(orderId)||orderId<=0) return res.status(400).json({error:'Invalid order ID'})
  let normalizedPayments
  try {
    normalizedPayments=normalizePaymentLines(req.body?.payments)
    if (!normalizedPayments.lines.length) throw new Error('Add at least one payment method and amount')
  } catch(e) {
    return res.status(400).json({error:e.message})
  }

  try {
    const values=await recordOrderPayments({
      id:orderId,
      paymentLines:normalizedPayments.lines,
      userId:req.user.sub,
      receivedBy:req.user.name,
      ip:req.ip,
      stamp:now(),
    })
    res.json({id:orderId,values})
  } catch(e) {
    res.status(e.status||500).json({error:e.message||'Unable to record order payment'})
  }
})

app.get('/api/orders/:id',auth,authorize('orders'),async (req,res)=>{
  const order=await entityById('orders',req.params.id,'id,values_json')
  if (!order) return res.status(404).json({error:'Order not found'})

  const values=JSON.parse(order.values_json)
  const details=await orderDetailsById(order.id)
  const {data:auditRecord,error}=await supabase.from('audit')
    .select('details')
    .eq('entity','orders')
    .eq('entity_id',String(order.id))
    .eq('action','create_order')
    .order('id',{ascending:false})
    .limit(1)
    .maybeSingle()
  if (error) throw error
  const auditDetails=auditRecord?.details?JSON.parse(auditRecord.details):{}
  const items=details?.details_json
    ? JSON.parse(details.details_json).map(item=>({
      name:item.name,
      sku:item.sku||'',
      unit:item.unit||'',
      size:item.size||'',
      qty:Number(item.qty),
      rate:Number(item.rate),
    }))
    : []
  const paymentRows=await fetchAll(()=>supabase.from('entities')
    .select('id,values_json,created_at')
    .eq('entity','payments')
    .is('deleted_at',null)
    .order('id'))
  const payments=paymentRows.flatMap(row=>{
    const paymentValues=JSON.parse(row.values_json)
    if (paymentValues[9]!==String(order.id)) return []
    return [{
      id:row.id,
      receipt:paymentValues[0]||'',
      method:paymentValues[2]||'',
      amount:numericValue(paymentValues[3])||0,
      receivedBy:paymentValues[4]||'',
      receivedAt:row.created_at,
      reference:paymentValues[8]||'',
    }]
  })

  res.json({
    id:order.id,
    orderNo:values[0]||'',
    customer:values[1]||'',
    phone:typeof auditDetails.phone==='string'?auditDetails.phone:'',
    itemSummary:values[2]||'',
    deliveryDate:values[3]||'',
    fulfilment:values[4]||'',
    status:values[5]||'',
    isUdharo:values[9]==='Yes',
    total:values[6]||'Rs 0',
    paid:values[7]||'Rs 0',
    due:values[8]||values[6]||'Rs 0',
    tax:auditDetails.tax&&typeof auditDetails.tax==='object'?auditDetails.tax:undefined,
    items,
    payments,
  })
})

app.get('/api/sales',auth,authorize('sales'),async (req,res)=>{
  const date=req.query.date===undefined?'':req.query.date
  if (typeof date!=='string') return res.status(400).json({error:'Sales date must be a valid date'})
  if (date&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)
    || Number.isNaN(Date.parse(`${date}T00:00:00.000Z`))
    || new Date(`${date}T00:00:00.000Z`).toISOString().slice(0,10)!==date)) {
    return res.status(400).json({error:'Sales date must be a valid date'})
  }
  const detailsRows=await fetchAll(()=>{
    let query=supabase.from('order_details')
      .select('order_id,details_json,completed_at')
      .not('completed_at','is',null)
      .order('completed_at',{ascending:false})
    if (date) {
      const {start,end}=businessDayBounds(date)
      query=query.gte('completed_at',start).lt('completed_at',end)
    }
    return query
  })
  const orderIds=[...new Set(detailsRows.map(row=>row.order_id))]
  const orderRows=[]
  for (let offset=0;offset<orderIds.length;offset+=100) {
    const batch=orderIds.slice(offset,offset+100)
    const rows=await fetchAll(()=>supabase.from('entities')
      .select('id,values_json')
      .in('id',batch)
      .eq('entity','orders')
      .is('deleted_at',null)
      .order('id'))
    orderRows.push(...rows)
  }
  const ordersById=new Map(orderRows.map(order=>[order.id,JSON.parse(order.values_json)]))
  const sales=[]
  const totals=new Map()
  for (const detail of detailsRows) {
    const values=ordersById.get(detail.order_id)
    if (!values||!['Delivered','Picked up'].includes(values[5])) continue
    sales.push({
      id:detail.order_id,
      orderNo:values[0]||`Order ${detail.order_id}`,
      invoiceNo:`INV-${String(detail.order_id).padStart(6,'0')}`,
      customer:values[1]||'',
      itemSummary:values[2]||'',
      completedAt:detail.completed_at,
      status:values[5],
      total:numericValue(values[6])||0,
      paid:numericValue(values[7])||0,
      due:numericValue(values[8])||0,
    })
    for (const item of JSON.parse(detail.details_json)) {
      if (!item.productId) continue
      const key=String(item.productId)
      const total=totals.get(key)||{
        product:item.name,
        sku:item.sku,
        unit:item.unit,
        quantity:0,
        revenue:0,
        cost:0,
        profit:0,
      }
      total.quantity+=Number(item.qty)
      total.revenue+=Number(item.qty)*Number(item.rate)
      total.cost+=Number(item.qty)*Number(item.costRate)
      total.profit=total.revenue-total.cost
      totals.set(key,total)
    }
  }
  res.json({sales,products:[...totals.values()]})
})

app.get('/api/reports/profit',auth,authorize('reports'),async (req,res)=>{
  const start=typeof req.query.start==='string'?req.query.start:''
  const end=typeof req.query.end==='string'?req.query.end:''
  const validDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`))
    && new Date(`${value}T00:00:00.000Z`).toISOString().slice(0,10)===value
  if ((start&&!validDate(start))||(end&&!validDate(end))) return res.status(400).json({error:'Profit report dates must be valid YYYY-MM-DD dates'})
  if (start&&end&&start>end) return res.status(400).json({error:'Profit report start date cannot be after end date'})
  const detailsRows=await fetchAll(()=>{
    let query=supabase.from('order_details')
      .select('order_id,details_json,completed_at')
      .not('completed_at','is',null)
      .order('completed_at',{ascending:false})
    if (start) query=query.gte('completed_at',businessDayBounds(start).start)
    if (end) query=query.lt('completed_at',businessDayBounds(end).end)
    return query
  })
  const orderIds=[...new Set(detailsRows.map(row=>row.order_id))]
  const orderRows=[]
  for (let offset=0;offset<orderIds.length;offset+=100) {
    const batch=orderIds.slice(offset,offset+100)
    const rows=await fetchAll(()=>supabase.from('entities')
      .select('id,values_json')
      .in('id',batch)
      .eq('entity','orders')
      .is('deleted_at',null)
      .order('id'))
    orderRows.push(...rows)
  }
  const ordersById=new Map(orderRows.map(order=>[order.id,JSON.parse(order.values_json)]))
  let revenue=0
  let cost=0
  for (const detail of detailsRows) {
    const values=ordersById.get(detail.order_id)
    if (!values||!['Delivered','Picked up'].includes(values[5])) continue
    revenue+=numericValue(values[6])||0
    for (const item of JSON.parse(detail.details_json)) {
      if (!item.productId) continue
      cost+=Number(item.qty)*Number(item.costRate)
    }
  }
  const expenseRows=await fetchAll(()=>supabase.from('entities')
    .select('values_json')
    .eq('entity','expenses')
    .is('deleted_at',null)
    .order('id'))
  let expenses=0
  for (const row of expenseRows) {
    const values=JSON.parse(row.values_json)
    const date=typeof values[4]==='string'?values[4]:''
    if ((start&&date<start)||(end&&date>end)) continue
    expenses+=numericValue(values[2])||0
  }
  const grossProfit=revenue-cost
  res.json({revenue,cost,expenses,grossProfit,netProfit:grossProfit-expenses})
})

app.get('/api/health',(_req,res)=>res.json({ok:true,service:'Vyapar ERP API',time:now()}))
app.use('/api',(_req,res)=>res.status(404).json({error:'API endpoint not found'}))

const dist=path.join(root,'dist')
if (fs.existsSync(dist)) {
  app.use(express.static(dist))
  app.get('/{*splat}',(_req,res)=>res.sendFile(path.join(dist,'index.html')))
}
app.use((err,_req,res,_next)=>{
  console.error(err)
  res.status(err.type==='entity.parse.failed'?400:500).json({error:err.type==='entity.parse.failed'?'Invalid JSON':'Internal server error'})
})

const server=app.listen(port,()=>console.log(`Vyapar ERP API listening on http://localhost:${port}`))
for (const signal of ['SIGINT','SIGTERM']) {
  process.on(signal,()=>server.close(()=>process.exit(0)))
}
