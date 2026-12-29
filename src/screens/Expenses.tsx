import TableScreen from './TableScreen'
export default function Expenses(){return <TableScreen allowDelete title="Expenses" columns={['Category','Description','Amount','Paid from','Date','Receipt']} rows={[]} inputTypes={{Date:'date',Amount:'number'}}/>}
