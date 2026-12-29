import TableScreen from './TableScreen'

function generateStaffUid() {
  const bytes = new Uint8Array(6)
  crypto.getRandomValues(bytes)
  const randomHex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase()
  return `STAFF-${randomHex}`
}

export default function Staff(){return <TableScreen allowDelete title="Staff" columns={['Staff','Role','Shift','Phone','Status','Salary','Salary Start Date','Salary Date','NFC UID','Action']} rows={[]} inputTypes={{Phone:'tel',Salary:'number','Salary Start Date':'date','Salary Date':'date'}} inputHints={{Salary:'Enter the staff member’s salary amount','Salary Start Date':'Choose when the salary starts','Salary Date':'Choose the salary payment date','NFC UID':'Generated automatically and cannot be edited'}} autoGenerateOnAdd={{'NFC UID':generateStaffUid}} hiddenOnAdd={['NFC UID']} disabledOnEdit={['NFC UID']}/>}
