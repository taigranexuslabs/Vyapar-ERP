export const PAYMENT_METHODS = ['Cash', 'Bank Transfer', 'eSewa', 'Khalti', 'Card', 'Cheque'] as const
export type PaymentMethod = typeof PAYMENT_METHODS[number]
export type OrderPaymentInput = {
  method: PaymentMethod
  amount: number
  reference?: string
}
