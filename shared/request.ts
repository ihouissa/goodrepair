// One maintenance request, from the report to the end: which step it is in, and who must act now.
export type Side = 'office' | 'tenant' | 'owner' | 'work'
/** Who must act in each step. */
export const NEXT = { new: 'office', who: 'office', phone: 'office', price: 'work', prices: 'office', above: 'office', owner: 'owner', no: 'office', accept: 'work', time: 'work', booked: 'work', doing: 'work', check: 'tenant', unfixed: 'work', fixed: 'office', finished: 'office', closed: null, stopped: null } as const satisfies Record<string, Side | null>
export type Stage = keyof typeof NEXT
export type StageInput = {
  problem: { status: string } | null
  job: { status: string; approval: string; estimate: number | null; contractor_id: string | null; assigned_to: string | null; accepted_at: string | null; visit_at: string | null; finished_at: string | null; fixed: string } | null
  quotes: { state: string }[]
  /** The tenant who reported it still lives there, so the tenant can say if it is fixed. */
  tenant: boolean
  /** The owner wants to be asked above this amount. Null: no owner, or no limit written down. */
  limit: number | null
  /** The person who does it works in the office app: nobody has to accept there. */
  staff: boolean
}
export const needsOwner = (j: { estimate: number | null; approval: string }, limit: number | null) => limit !== null && j.estimate !== null && j.estimate > limit && !['yes', 'urgent'].includes(j.approval)
export function stageOf({ problem, job: j, quotes, tenant, limit, staff }: StageInput): Stage {
  if (!j) return problem?.status === 'closed' ? 'closed' : 'new'
  if (j.status === 'done') return 'closed'; if (j.status === 'cancelled') return 'stopped'
  if (j.finished_at) return j.fixed === 'yes' ? 'fixed' : tenant ? 'check' : 'finished'
  if (j.approval === 'asked') return 'owner'; if (j.approval === 'no') return 'no'; if (needsOwner(j, limit)) return 'above'
  const chosen = quotes.some(q => q.state === 'chosen')
  if (!chosen && !j.assigned_to) return quotes.some(q => q.state === 'given') ? 'prices' : quotes.some(q => q.state === 'asked') ? 'price' : j.contractor_id ? 'phone' : 'who'
  if (!j.accepted_at && (chosen || !staff)) return 'accept'
  if (j.status === 'doing') return 'doing'; if (j.visit_at) return 'booked'; return j.fixed === 'no' ? 'unfixed' : 'time'
}
