import { BrowserRouter, Route, Routes } from 'react-router'
import ActivateAccount from './components/ActivateAccount'
import ForgotPassword from './components/ForgotPassword'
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

        {/* Every other address shows Forgot Password until a login page exists. */}
        <Route path="*" element={<ForgotPassword />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
