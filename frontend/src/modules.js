import {
  Sparkles,
  Ticket,
  BookOpen,
  Layers,
  ChartColumn,
  Settings,
  Users,
  UserRound,
  ListChecks,
  KeyRound,
} from 'lucide-react'
import { EMPLOYEE, ADMIN, AGENT } from '../../shared/roles'

export const homes = { [EMPLOYEE]: '/employee', [AGENT]: '/support', [ADMIN]: '/admin' }
const assistant = {
  path: '/assistant',
  title: 'AI Support',
  icon: Sparkles,
  detail: 'Search approved company guides and review sources.',
}
const tickets = {
  path: '/my-tickets',
  title: 'My Tickets',
  icon: Ticket,
}
const knowledge = {
  path: '/knowledge',
  title: 'Knowledge Base',
  icon: BookOpen,
  detail: 'Browse processed support documents.',
}
const assigned = {
  path: '/assigned',
  title: 'Assigned Tickets',
  icon: ListChecks,
}
const all = {
  path: '/all-tickets',
  title: 'Support Queue',
  icon: Layers,
}
const analytics = {
  path: '/analytics',
  title: 'Analytics',
  icon: ChartColumn,
  detail: 'Operational metrics and AI evaluation reports.',
}
export const settings = {
  path: '/settings',
  title: 'Settings',
  icon: Settings,
  detail: 'Personal settings and security.',
}
export const profile = {
  path: '/profile',
  title: 'Profile',
  icon: UserRound,
}
export const users = {
  path: '/users',
  title: 'User Management',
  icon: Users,
}
export const tools = {
  [EMPLOYEE]: [assistant, tickets],
  [AGENT]: [assigned, all, assistant, tickets, knowledge],
  [ADMIN]: [all, assistant, tickets, users, knowledge, analytics],
}
export function navigation(role) {
  return [...tools[role], profile, ...(role === AGENT ? [] : [settings])]
}
export const ticketPages = [tickets, assigned, all]
export const previews = [assistant, knowledge, analytics, settings]
export const modules = [
  ...previews,
  ...ticketPages,
  { path: '/tickets/new', title: 'New ticket' },
  { path: '/tickets/:number', title: 'Ticket details' },
  profile,
  users,
  { path: '/password', title: 'Change password', icon: KeyRound },
  { path: '/unauthorized', title: 'Access denied' },
]
