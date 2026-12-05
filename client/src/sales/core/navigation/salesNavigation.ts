import {
  LayoutDashboard,
  Users,
  Target,
  Handshake,
  Layers,
  GraduationCap,
  Calculator,
  Grid,
  Headphones,
  Settings,
} from 'lucide-react';

export const salesNavigation = [
  {
    label: 'Dashboard',
    path: '/sales',
    icon: LayoutDashboard,
    group: 'main',
    end: true,
    adminOnly: false,
  },
  {
    label: 'Prospects',
    path: '/sales/prospects',
    icon: Users,
    group: 'pipeline',
    end: false,
    adminOnly: false,
  },
  {
    label: 'Targets',
    path: '/sales/targets',
    icon: Target,
    group: 'pipeline',
    end: false,
    adminOnly: false,
  },
  {
    label: 'Opportunities',
    path: '/sales/opportunities',
    icon: Handshake,
    group: 'pipeline',
    end: false,
    adminOnly: false,
  },
  {
    label: 'Material Library',
    path: '/sales/materials',
    icon: Layers,
    group: 'knowledge',
    end: false,
    adminOnly: false,
  },
  {
    label: 'Training Catalog',
    path: '/sales/training',
    icon: GraduationCap,
    group: 'knowledge',
    end: false,
    adminOnly: false,
  },
  {
    label: 'Pricing Calculator',
    path: '/sales/pricing',
    icon: Calculator,
    group: 'knowledge',
    end: false,
    adminOnly: false,
  },
  {
    label: 'Selling Stream Matrix',
    path: '/sales/selling-streams',
    icon: Grid,
    group: 'knowledge',
    end: false,
    adminOnly: false,
  },
  {
    label: 'Mock Calls',
    path: '/sales/mock-calls',
    icon: Headphones,
    group: 'knowledge',
    end: false,
    adminOnly: false,
  },
  {
    label: 'Admin',
    path: '/sales/admin',
    icon: Settings,
    group: 'administration',
    end: false,
    adminOnly: true,
  },
];

export const salesNavigationGroups = [
  {
    id: 'main',
    label: '',
  },
  {
    id: 'pipeline',
    label: 'Sales Pipeline',
  },
  {
    id: 'knowledge',
    label: 'Knowledge & Training',
  },
  {
    id: 'administration',
    label: 'Administration',
  },
];