/** Domain events. Services emit these AFTER their transaction commits; listeners never block the request. */
export const EVENTS = {
  ORDER_PLACED: 'order.placed',
  ORDER_CONFIRMED: 'order.confirmed',
  PAYMENT_FAILED: 'payment.failed',
  SHIPMENT_STATUS: 'shipment.status',
  REFUND_SUCCEEDED: 'refund.succeeded',
  RETURN_UPDATED: 'return.updated',
  SELLER_APPROVED: 'seller.approved',
  SELLER_REJECTED: 'seller.rejected',
  SELLER_BANK_CHANGED: 'seller.bank_changed',
  SELLER_CANCEL_FEE: 'seller.cancel_fee',
  WARRANTY_UPDATED: 'warranty.updated',
  WARRANTY_OVERDUE: 'warranty.overdue',
  SELLER_LATE_PACKING: 'seller.late_packing',
  PAYOUT_PAID: 'payout.paid',
  TICKET_REPLIED: 'ticket.replied',
  PRICE_CHANGED: 'product.price_changed',
  VARIANT_RESTOCKED: 'variant.restocked',
  // seller alerts
  QUESTION_ASKED: 'question.asked',
  RETURN_REQUESTED: 'return.requested',
  PRODUCT_MODERATED: 'product.moderated',
  // staff alerts
  DELIVERY_FAILED: 'delivery.failed',
  REFUND_REQUESTED: 'refund.requested',
  STOCKTAKE_SUBMITTED: 'stocktake.submitted',
  CASH_SHORT: 'cash.short',
} as const;

export interface OrderEvent { orderId: string }
export interface ShipmentStatusEvent { sellerOrderId: string; status: string }
export interface IdEvent { id: string; reason?: string; status?: string }
