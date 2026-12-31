import { Sparkles, Ticket, BookOpen, Layers, ChartColumn, Settings } from 'lucide-react'

export const assistant = {
  path: '/assistant',
  title: 'AI Support Assistant',
  icon: Sparkles,
  tone: 'blue',
  description: 'Get step-by-step help with technical issues.',
  detail:
    'The assistant will search approved company guides and cite the sources behind each suggested fix.',
}
export const tickets = {
  path: '/my-tickets',
  title: 'My Tickets',
  icon: Ticket,
  tone: 'violet',
  description: 'Create support tickets and track their progress.',
  detail:
    'Employees will be able to submit issues, read replies and follow each request through resolution.',
}
export const knowledge = {
  path: '/knowledge',
  title: 'Knowledge Base',
  icon: BookOpen,
  tone: 'teal',
  description: 'Browse IT guides, policies and common fixes.',
  detail:
    'Employees will be able to search published documentation. Support teams will maintain the guides used by the assistant.',
}
export const support = [assistant, tickets, knowledge]
export const management = [
  {
    path: '/all-tickets',
    title: 'All Tickets',
    icon: Layers,
    detail:
      'Agents will be able to triage incoming requests, assign owners and update ticket status.',
  },
  {
    path: '/analytics',
    title: 'Analytics',
    icon: ChartColumn,
    detail:
      'Support leads will be able to review request volume and resolution times once ticket history is available.',
  },
]
export const settings = {
  path: '/settings',
  title: 'Settings',
  icon: Settings,
  detail: 'Account and workspace preferences will become available after sign-in is implemented.',
}
export const modules = [...support, ...management, settings]
