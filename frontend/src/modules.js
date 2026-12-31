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
  detail: 'The assistant will search approved company guides and cite sources.',
}
const tickets = {
  path: '/my-tickets',
  title: 'My Tickets',
  icon: Ticket,
  detail: 'Employees will be able to submit issues and follow replies.',
}
const knowledge = {
  path: '/knowledge',
  title: 'Knowledge Base',
  icon: BookOpen,
  detail: 'Support teams will maintain guides used by the assistant.',
}
const assigned = {
  path: '/assigned',
  title: 'Assigned Tickets',
  icon: ListChecks,
  detail: 'Agents will be able to prioritize and resolve assigned requests.',
}
const all = {
  path: '/all-tickets',
  title: 'All Tickets',
  icon: Layers,
  detail: 'Support teams will triage and assign requests.',
}
const analytics = {
  path: '/analytics',
  title: 'Analytics',
  icon: ChartColumn,
  detail: 'Reports will use real ticket history.',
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
  [AGENT]: [assigned, all, knowledge],
  [ADMIN]: [all, users, knowledge, analytics],
}
export function navigation(role) {
  return [...tools[role], profile, ...(role === AGENT ? [] : [settings])]
}
export const previews = [assistant, tickets, assigned, all, knowledge, analytics, settings]
export const modules = [
  ...previews,
  profile,
  users,
  { path: '/password', title: 'Change password', icon: KeyRound },
  { path: '/unauthorized', title: 'Access denied' },
]
