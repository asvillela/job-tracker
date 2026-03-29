import { BrowserRouter, Routes, Route, NavLink } from 'react-router-dom'
import Dashboard from './pages/Dashboard'
import Profile from './pages/Profile'
import Interests from './pages/Interests'

function Nav() {
  const link = ({ isActive }) =>
    `px-3 py-1 rounded-md text-sm font-medium transition-colors ${isActive ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-100'}`

  return (
    <nav className="sticky top-0 z-40 border-b border-gray-200 bg-white/95 backdrop-blur-sm px-6 py-3 flex items-center gap-2">
      <span className="font-bold text-gray-800 mr-4 text-sm tracking-tight">Job Tracker</span>
      <NavLink to="/" end className={link}>Dashboard</NavLink>
      <NavLink to="/interests" className={link}>Interests</NavLink>
      <NavLink to="/profile" className={link}>Profile</NavLink>
    </nav>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <div className="min-h-screen bg-gray-50">
        <Nav />
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/interests" element={<Interests />} />
          <Route path="/profile" element={<Profile />} />
        </Routes>
      </div>
    </BrowserRouter>
  )
}
