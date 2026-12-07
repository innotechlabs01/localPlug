/**
 * Assignment lifecycle shared by the driver dashboard (`/driver`) and the
 * assignments page (`/driver/assignments`).
 *
 * Both surfaces filter and label the same assignments, so the status sets
 * live here. Before this module the dashboard knew about `confirmed` while
 * the assignments page did not: a trip could be "active" on the map and
 * invisible in the page where it is actually managed.
 */

/**
 * Statuses that mean "the driver is on shift". Anything else (notably
 * `inactive`) means the driver must not receive requests, assignments or
 * broadcast their GPS position.
 * Mirrors the filter used by `/api/drivers/available` and the admin dispatch.
 */
export const ONLINE_DRIVER_STATUSES = ['available', 'active', 'on_route', 'busy']

export const PENDING_ASSIGNMENT_STATUSES = ['pending', 'pending_acceptance', 'offered']
/**
 * Assignment statuses the driver can still act on.
 *
 * These must stay aligned with `TRANSITIONS` in
 * `app/api/driver/assignments/[id]/action/route.ts`: a status listed here
 * that the API cannot move forward shows a button that always answers 409.
 * `confirmed` is an ORDER status, not an assignment status, so it is not
 * part of this set.
 */
export const ACTIVE_ASSIGNMENT_STATUSES = ['accepted', 'confirmed_to_client', 'en_route', 'in_progress']
export const HISTORY_ASSIGNMENT_STATUSES = ['completed', 'cancelled', 'declined', 'expired']

/** Order states that invalidate an offer: the trip no longer exists. */
export const CANCELLED_ORDER_STATUSES = ['cancelled', 'completed']

export interface AssignmentOrderState {
  order_status?: string | null
  order_dispatch_status?: string | null
}

/** The order behind the assignment was cancelled or already completed. */
export function isOfferCancelled(a: AssignmentOrderState): boolean {
  return CANCELLED_ORDER_STATUSES.includes(a.order_status || '') ||
    CANCELLED_ORDER_STATUSES.includes(a.order_dispatch_status || '')
}

/** A live offer the driver can still accept. */
export function isPendingOffer(a: AssignmentOrderState & { status: string }): boolean {
  return PENDING_ASSIGNMENT_STATUSES.includes(a.status) && !isOfferCancelled(a)
}

export type AssignmentTab = 'pending' | 'active' | 'history'

/** Which tab an assignment belongs to. */
export function assignmentTabOf(status: string): AssignmentTab {
  if (PENDING_ASSIGNMENT_STATUSES.includes(status)) return 'pending'
  if (ACTIVE_ASSIGNMENT_STATUSES.includes(status)) return 'active'
  return 'history'
}
