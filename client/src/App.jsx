import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import ActivateAccount from './components/ActivateAccount'
import ForgotPassword from './components/ForgotPassword'
import Home from './components/Home'
import Login from './components/Login'
import ResetPassword from './components/ResetPassword'
import './App.css'

function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* The server's emails link to these two paths, so don't rename them. */}
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/activate" element={<ActivateAccount />} />

        <Route path="/forgot-password" element={<ForgotPassword />} />

        <Route path="/login" element={<Login />} />

        {/* Home sends anyone who is not logged in to /login. */}
        <Route path="/" element={<Home />} />

        {/* Unknown addresses go to Home. */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
