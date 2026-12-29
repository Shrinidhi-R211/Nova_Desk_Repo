import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import ActivateAccount from './components/ActivateAccount'
import Assistant from './components/Assistant'
import CustomerDetails from './components/CustomerDetails'
import Customers from './components/Customers'
import Dashboard from './components/Dashboard'
import Documents from './components/Documents'
import ForgotPassword from './components/ForgotPassword'
import Layout from './components/Layout'
import Login from './components/Login'
import ResetPassword from './components/ResetPassword'
import Tasks from './components/Tasks'
import TeamLinks from './components/TeamLinks'
import Users from './components/Users'
import './App.css'

const STAFF = ['Admin', 'Manager', 'Employee']
const EVERYONE = [...STAFF, 'Customer']

// The menu, in this order. Each person only sees the pages that list their role.
const PAGES = [
  { path: '/', label: 'Dashboard', roles: EVERYONE },
  { path: '/tasks', label: 'Tasks', roles: STAFF },
  { path: '/customers', label: 'Customers', roles: STAFF },
  { path: '/documents', label: 'Documents', roles: EVERYONE },
  { path: '/users', label: 'People', roles: ['Admin', 'Manager'] },
  { path: '/team-links', label: 'Team links', roles: ['Admin', 'Manager'] },
  { path: '/assistant', label: 'AI assistant', roles: EVERYONE },
]

function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* The server's emails link to these two paths, so don't rename them. */}
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/activate" element={<ActivateAccount />} />

        <Route path="/forgot-password" element={<ForgotPassword />} />

        <Route path="/login" element={<Login />} />

        {/* Layout sends anyone who is not logged in to /login. */}
        <Route element={<Layout pages={PAGES} />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/tasks" element={<Tasks />} />
          <Route path="/customers" element={<Customers />} />
          <Route path="/customers/:id" element={<CustomerDetails />} />
          <Route path="/documents" element={<Documents />} />
          <Route path="/users" element={<Users />} />
          <Route path="/team-links" element={<TeamLinks />} />
          <Route path="/assistant" element={<Assistant />} />
        </Route>

        {/* Unknown addresses go to the dashboard. */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
