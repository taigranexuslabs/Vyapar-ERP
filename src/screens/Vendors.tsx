import TableScreen from './TableScreen'
export default function Vendors(){return <TableScreen readOnly title="Vendors" columns={['Vendor','Phone','To pay','Paid','Last bill','Action']} rows={[]} inputTypes={{Phone:'tel','To pay':'number',Paid:'number','Last bill':'date'}}/>}
