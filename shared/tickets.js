export const categories = [
  'Network and Connectivity',
  'Hardware',
  'Software',
  'Account and Access',
  'Email and Communication',
  'Security',
  'Database',
  'Other',
]
export const priorities = ['Low', 'Medium', 'High', 'Urgent']
export const OPEN = 'Open',
  PROGRESS = 'In Progress',
  WAITING = 'Waiting for Employee',
  RESOLVED = 'Resolved',
  CLOSED = 'Closed',
  CANCELLED = 'Cancelled'
export const active = [OPEN, PROGRESS, WAITING]
export const states = [...active, RESOLVED, CLOSED, CANCELLED]
export const transitions = {
  [OPEN]: [PROGRESS, CANCELLED],
  [PROGRESS]: [WAITING, RESOLVED],
  [WAITING]: [PROGRESS],
  [RESOLVED]: [CLOSED, PROGRESS],
  [CLOSED]: [],
  [CANCELLED]: [],
}
export const limits = { title: 140, description: 5000, message: 2000 }
