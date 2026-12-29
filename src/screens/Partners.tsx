import TableScreen from './TableScreen'
export default function Partners(){return <TableScreen allowDelete title="Partners" columns={['Partner','Investment','Withdrawal','Share','Profit','Action']} rows={[]} inputTypes={{Investment:'number',Withdrawal:'number',Share:'number',Profit:'number'}}/>}
