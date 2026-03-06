import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Wallet, Gift, LogOut, ArrowRight, Coins, AlertCircle, CheckCircle2, User as UserIcon, Lock, Mail, Shield, Settings, Users, PlusCircle, X, LayoutDashboard, Zap, Smartphone, Plus, RefreshCw } from 'lucide-react';
import { auth } from './firebase';
import { 
  createUserWithEmailAndPassword, 
  signInWithEmailAndPassword, 
  signOut, 
  onAuthStateChanged,
  User as FirebaseUser 
} from 'firebase/auth';

interface User {
  id: string;
  username: string;
  balance: number;
}

interface SurpriseCode {
  code: string;
  amount: number;
  max_claims: number;
  current_claims: number;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [view, setView] = useState<'login' | 'register' | 'dashboard' | 'admin' | 'profile' | 'withdrawal'>('login');
  const [withdrawalMethod, setWithdrawalMethod] = useState<'ultra' | 'vsv' | 'upi' | null>(null);
  const [withdrawalNumber, setWithdrawalNumber] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [specialCode, setSpecialCode] = useState('');
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [upiId, setUpiId] = useState('');
  const [transferRecipient, setTransferRecipient] = useState('');
  const [transferAmount, setTransferAmount] = useState('');
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [loading, setLoading] = useState(false);
  const [authChecking, setAuthChecking] = useState(true);
  const [isMaintenance, setIsMaintenance] = useState(false);
  const [isBanned, setIsBanned] = useState(false);
  const [minWithdrawal, setMinWithdrawal] = useState(100);
  const [maxWithdrawal, setMaxWithdrawal] = useState(10000);
  const [transferTax, setTransferTax] = useState(2);
  const [withdrawalError, setWithdrawalError] = useState<string | null>(null);

  // Admin States
  const [adminToken, setAdminToken] = useState<string | null>(localStorage.getItem('admin_token'));
  const [adminUsername, setAdminUsername] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [banUsername, setBanUsername] = useState('');
  const [newCode, setNewCode] = useState({ code: '', amount: '', maxClaims: '' });
  const [adminStats, setAdminStats] = useState<{ usersCount: number; codes: SurpriseCode[] } | null>(null);

  useEffect(() => {
    checkMaintenance();
    const unsubscribe = onAuthStateChanged(auth, async (fUser) => {
      setAuthChecking(true);
      if (fUser) {
        setFirebaseUser(fUser);
        await syncAndFetchUser(fUser);
      } else {
        setFirebaseUser(null);
        setUser(null);
        if (view !== 'admin') setView('login');
      }
      setAuthChecking(false);
    });
    return () => unsubscribe();
  }, []);

  const checkMaintenance = async () => {
    try {
      const res = await fetch('/api/settings');
      const data = await res.json();
      if (data.success) {
        setIsMaintenance(data.maintenance);
        setMinWithdrawal(data.minWithdrawal);
        setMaxWithdrawal(data.maxWithdrawal);
        setTransferTax(data.transferTax);
      }
    } catch (err) {
      console.error('Maintenance check failed');
    }
  };

  const syncAndFetchUser = async (fUser: FirebaseUser) => {
    try {
      const res = await fetch('/api/sync-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          firebaseUid: fUser.uid, 
          username: fUser.displayName || fUser.email?.split('@')[0] || 'User',
          email: fUser.email
        }),
      });
      const data = await res.json();
      if (data.success) {
        setUser({
          id: data.user.firebase_uid,
          username: data.user.username,
          balance: data.user.balance
        });
        if (view !== 'admin') setView('dashboard');
      } else if (data.error === 'BANNED') {
        setIsBanned(true);
        await signOut(auth);
      } else if (data.error === 'MAINTENANCE') {
        setIsMaintenance(true);
      } else {
        showMessage(data.error || 'Failed to sync account', 'error');
      }
    } catch (err) {
      console.error('Failed to sync user', err);
      showMessage('Network error during sync', 'error');
    }
  };

  const showMessage = (text: string, type: 'success' | 'error') => {
    setMessage({ text, type });
    setTimeout(() => setMessage(null), 3000);
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      await syncAndFetchUser(userCredential.user);
      showMessage('Registration successful!', 'success');
    } catch (err: any) {
      showMessage(err.message || 'Registration failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, email, password);
      showMessage('Welcome back!', 'success');
    } catch (err: any) {
      showMessage(err.message || 'Login failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleRedeem = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await fetch('/api/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ firebaseUid: user.id, code: specialCode }),
      });
      const data = await res.json();
      if (data.success) {
        setUser({ ...user, balance: data.newBalance });
        showMessage('Code redeemed successfully!', 'success');
        setSpecialCode('');
      } else {
        showMessage(data.error, 'error');
      }
    } catch (err) {
      showMessage('Connection error', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !withdrawalMethod) return;
    const amount = parseFloat(withdrawAmount);
    if (isNaN(amount) || amount < 2) {
      showMessage('Minimum withdrawal is ₹2', 'error');
      return;
    }
    if (!withdrawalNumber) {
      showMessage(`Please enter your ${withdrawalMethod.toUpperCase()} details`, 'error');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/withdraw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          firebaseUid: user.id, 
          amount, 
          method: withdrawalMethod,
          details: withdrawalNumber 
        }),
      });
      const data = await res.json();
      if (data.success) {
        setUser({ ...user, balance: data.newBalance });
        showMessage(`Withdrawal request for ₹${amount} via ${withdrawalMethod.toUpperCase()} submitted!`, 'success');
        setWithdrawAmount('');
        setWithdrawalNumber('');
        setWithdrawalMethod(null);
        setWithdrawalError(null);
        setView('dashboard');
      } else {
        setWithdrawalError(data.error || 'Withdrawal failed. Please check your details.');
      }
    } catch (err) {
      setWithdrawalError('A connection error occurred. Please check your internet and try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const amount = parseFloat(transferAmount);
    if (isNaN(amount) || amount <= 0) {
      showMessage('Invalid amount', 'error');
      return;
    }
    if (!transferRecipient) {
      showMessage('Please enter recipient username', 'error');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/transfer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          senderFirebaseUid: user.id, 
          recipientUsername: transferRecipient, 
          amount 
        }),
      });
      const data = await res.json();
      if (data.success) {
        setUser({ ...user, balance: data.newBalance });
        showMessage(`Successfully transferred ₹${amount} to ${transferRecipient}`, 'success');
        setTransferAmount('');
        setTransferRecipient('');
      } else {
        showMessage(data.error, 'error');
      }
    } catch (err) {
      showMessage('Connection error', 'error');
    } finally {
      setLoading(false);
    }
  };
  const logout = async () => {
    try {
      await signOut(auth);
      setUser(null);
      setFirebaseUser(null);
      setView('login');
    } catch (err) {
      console.error('Logout failed', err);
    }
  };

  // Admin Functions
  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: adminUsername, password: adminPassword }),
      });
      const data = await res.json();
      if (data.success) {
        setAdminToken(data.token);
        localStorage.setItem('admin_token', data.token);
        fetchAdminStats();
        showMessage('Admin logged in!', 'success');
      } else {
        showMessage(data.error, 'error');
      }
    } catch (err) {
      showMessage('Admin login failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  const fetchAdminStats = async () => {
    try {
      const res = await fetch('/api/admin/stats');
      const data = await res.json();
      if (data.success) {
        setAdminStats({ usersCount: data.usersCount, codes: data.codes });
      }
    } catch (err) {
      console.error('Failed to fetch admin stats');
    }
  };

  const toggleMaintenance = async (on: boolean) => {
    try {
      await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: 'maintenance', value: on ? 'on' : 'off' }),
      });
      setIsMaintenance(on);
      showMessage(`Maintenance mode ${on ? 'ON' : 'OFF'}`, 'success');
    } catch (err) {
      showMessage('Failed to update settings', 'error');
    }
  };

  const updateWithdrawalLimits = async (min: string, max: string, tax: string) => {
    try {
      await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: 'min_withdrawal', value: min }),
      });
      await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: 'max_withdrawal', value: max }),
      });
      await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: 'transfer_tax', value: tax }),
      });
      setMinWithdrawal(Number(min));
      setMaxWithdrawal(Number(max));
      setTransferTax(Number(tax));
      showMessage('Settings updated!', 'success');
    } catch (err) {
      showMessage('Failed to update settings', 'error');
    }
  };

  const handleBanUser = async (ban: boolean) => {
    try {
      const res = await fetch('/api/admin/ban', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: banUsername, ban }),
      });
      const data = await res.json();
      if (data.success) {
        showMessage(`User ${ban ? 'banned' : 'unbanned'} successfully`, 'success');
        setBanUsername('');
      } else {
        showMessage(data.error, 'error');
      }
    } catch (err) {
      showMessage('Action failed', 'error');
    }
  };

  const handleCreateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/admin/create-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          code: newCode.code, 
          amount: parseFloat(newCode.amount), 
          maxClaims: parseInt(newCode.maxClaims) 
        }),
      });
      const data = await res.json();
      if (data.success) {
        showMessage('Surprise code created!', 'success');
        setNewCode({ code: '', amount: '', maxClaims: '' });
        fetchAdminStats();
      } else {
        showMessage(data.error, 'error');
      }
    } catch (err) {
      showMessage('Failed to create code', 'error');
    }
  };

  if (isMaintenance && view !== 'admin') {
    return (
      <div className="min-h-screen bg-neutral-900 flex items-center justify-center p-6 text-center">
        <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="max-w-md">
          <div className="w-20 h-20 bg-amber-500 rounded-3xl flex items-center justify-center text-white mx-auto mb-8 shadow-2xl shadow-amber-500/20">
            <Settings size={40} className="animate-spin-slow" />
          </div>
          <h1 className="text-3xl font-black text-white mb-4 tracking-tight uppercase">App Under Maintenance</h1>
          <p className="text-neutral-400 text-lg mb-8 leading-relaxed">
            APP IN UNDER MANTANACE WAIT FOR FIX.<br />
            AND CONTACT TO ADMIN.
          </p>
          <div className="p-4 bg-neutral-800 rounded-2xl border border-neutral-700">
            <p className="text-amber-500 font-bold">Estimated fix time: Soon</p>
          </div>
          <button 
            onClick={() => setView('admin')}
            className="mt-8 text-neutral-600 hover:text-neutral-400 text-sm font-medium transition-colors"
          >
            Admin Access
          </button>
        </motion.div>
      </div>
    );
  }

  if (isBanned) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-6 text-center">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="max-w-md bg-white p-10 rounded-[2.5rem] shadow-2xl border border-rose-100">
          <div className="w-20 h-20 bg-rose-500 rounded-3xl flex items-center justify-center text-white mx-auto mb-8">
            <Shield size={40} />
          </div>
          <h1 className="text-2xl font-black text-neutral-900 mb-4">Account Blocked</h1>
          <p className="text-neutral-500 mb-8">
            Your account has been banned due to a violation of our terms. You can no longer access the dashboard.
          </p>
          <button 
            onClick={() => setIsBanned(false)}
            className="w-full py-4 bg-neutral-900 text-white font-bold rounded-2xl hover:bg-black transition-all"
          >
            Back to Home
          </button>
        </motion.div>
      </div>
    );
  }

  if (authChecking) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
          <p className="text-neutral-500 font-medium animate-pulse">Checking authentication...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-50 font-sans text-neutral-900">
      {/* Toast Notification */}
      <AnimatePresence>
        {message && (
          <motion.div
            initial={{ opacity: 0, y: -50, scale: 0.9 }}
            animate={{ opacity: 1, y: 20, scale: 1 }}
            exit={{ opacity: 0, y: -50, scale: 0.9 }}
            transition={{ type: "spring", damping: 15, stiffness: 300 }}
            className={`fixed top-0 left-1/2 -translate-x-1/2 z-50 px-6 py-3 rounded-full shadow-lg flex items-center gap-2 ${
              message.type === 'success' ? 'bg-emerald-500 text-white' : 'bg-rose-500 text-white'
            }`}
          >
            {message.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
            <span className="font-medium">{message.text}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <header className="bg-white border-b border-neutral-200 sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2 cursor-pointer" onClick={() => setView(user ? 'dashboard' : 'login')}>
            <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center text-white shadow-indigo-200 shadow-lg">
              <Gift size={24} />
            </div>
            <h1 className="text-xl font-bold tracking-tight text-neutral-900">
              KPG <span className="text-indigo-600">SURPRISE</span>
            </h1>
          </div>
          <div className="flex items-center gap-3">
            {user && view !== 'dashboard' && (
              <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => setView('dashboard')}
                className="hidden sm:flex items-center gap-2 px-4 py-2 bg-indigo-50 text-indigo-600 rounded-xl font-bold hover:bg-indigo-100 transition-all"
              >
                <LayoutDashboard size={18} />
                Dashboard
              </motion.button>
            )}
            {user && view !== 'profile' && (
              <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => setView('profile')}
                className="hidden sm:flex items-center gap-2 px-4 py-2 bg-neutral-100 text-neutral-600 rounded-xl font-bold hover:bg-neutral-200 transition-all"
              >
                <UserIcon size={18} />
                Profile
              </motion.button>
            )}
            <motion.button 
              whileHover={{ scale: 1.1, rotate: 5 }}
              whileTap={{ scale: 0.9 }}
              onClick={() => {
                if (adminToken) {
                  setView('admin');
                  fetchAdminStats();
                } else {
                  setView('admin');
                }
              }}
              className="p-2 text-neutral-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-all"
              title="Admin Panel"
            >
              <Shield size={20} />
            </motion.button>
            {user && (
              <>
                <div className="hidden sm:flex flex-col items-end">
                  <span className="text-xs text-neutral-500 font-medium uppercase tracking-wider">Logged in as</span>
                  <span className="text-sm font-semibold">{user.username}</span>
                </div>
                <motion.button
                  whileHover={{ scale: 1.1, color: '#e11d48' }}
                  whileTap={{ scale: 0.9 }}
                  onClick={logout}
                  className="p-2 text-neutral-500 hover:text-rose-600 hover:bg-rose-50 transition-colors rounded-lg"
                  title="Logout"
                >
                  <LogOut size={20} />
                </motion.button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-8">
        {view === 'admin' ? (
          <div className="max-w-4xl mx-auto">
            {!adminToken ? (
              <div className="max-w-md mx-auto mt-12">
                <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="bg-white p-10 rounded-[2.5rem] shadow-2xl border border-neutral-200">
                  <div className="text-center mb-8">
                    <Shield size={48} className="mx-auto text-indigo-600 mb-4" />
                    <h2 className="text-2xl font-black">Admin Access</h2>
                    <p className="text-neutral-500">Enter credentials to manage the platform.</p>
                  </div>
                    <form onSubmit={handleAdminLogin} className="space-y-4">
                      <input
                        type="text"
                        placeholder="Admin Username"
                        value={adminUsername}
                        onChange={(e) => setAdminUsername(e.target.value)}
                        className="w-full px-5 py-4 bg-neutral-50 border border-neutral-200 rounded-2xl outline-none focus:border-indigo-500 transition-all"
                      />
                      <input
                        type="password"
                        placeholder="Admin Password"
                        value={adminPassword}
                        onChange={(e) => setAdminPassword(e.target.value)}
                        className="w-full px-5 py-4 bg-neutral-50 border border-neutral-200 rounded-2xl outline-none focus:border-indigo-500 transition-all"
                      />
                      <motion.button 
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        className="w-full py-4 bg-indigo-600 text-white font-bold rounded-2xl hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100"
                      >
                        Login as Admin
                      </motion.button>
                    </form>
                </motion.div>
              </div>
            ) : (
              <div className="space-y-8">
                <div className="flex items-center justify-between">
                  <h2 className="text-3xl font-black">Admin Dashboard</h2>
                  <button 
                    onClick={() => {
                      setAdminToken(null);
                      localStorage.removeItem('admin_token');
                      setView('login');
                    }}
                    className="px-4 py-2 text-rose-600 font-bold hover:bg-rose-50 rounded-xl transition-all"
                  >
                    Exit Admin
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {/* Maintenance Toggle */}
                  <motion.div 
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="bg-white p-6 rounded-3xl border border-neutral-200 shadow-sm"
                  >
                    <div className="flex items-center gap-3 mb-4">
                      <Settings className="text-amber-500" />
                      <h3 className="font-bold">Maintenance Mode</h3>
                    </div>
                    <div className="flex gap-2">
                      <motion.button 
                        whileTap={{ scale: 0.95 }}
                        onClick={() => toggleMaintenance(true)}
                        className={`flex-1 py-3 rounded-xl font-bold transition-all ${isMaintenance ? 'bg-amber-500 text-white' : 'bg-neutral-100 text-neutral-400'}`}
                      >
                        ON
                      </motion.button>
                      <motion.button 
                        whileTap={{ scale: 0.95 }}
                        onClick={() => toggleMaintenance(false)}
                        className={`flex-1 py-3 rounded-xl font-bold transition-all ${!isMaintenance ? 'bg-emerald-500 text-white' : 'bg-neutral-100 text-neutral-400'}`}
                      >
                        OFF
                      </motion.button>
                    </div>
                  </motion.div>

                  {/* Withdrawal & Tax Limits */}
                  <motion.div 
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.1 }}
                    className="bg-white p-6 rounded-3xl border border-neutral-200 shadow-sm md:col-span-2"
                  >
                    <div className="flex items-center gap-3 mb-4">
                      <Wallet className="text-indigo-600" />
                      <h3 className="font-bold">Withdrawal & Tax Limits</h3>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-neutral-400 font-bold uppercase mb-1">Min Withdrawal (₹)</label>
                        <input
                          type="number"
                          value={minWithdrawal}
                          onChange={(e) => setMinWithdrawal(Number(e.target.value))}
                          className="w-full px-4 py-3 bg-neutral-50 border border-neutral-200 rounded-xl outline-none focus:border-indigo-500 transition-all"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-neutral-400 font-bold uppercase mb-1">Max Withdrawal (₹)</label>
                        <input
                          type="number"
                          value={maxWithdrawal}
                          onChange={(e) => setMaxWithdrawal(Number(e.target.value))}
                          className="w-full px-4 py-3 bg-neutral-50 border border-neutral-200 rounded-xl outline-none focus:border-indigo-500 transition-all"
                        />
                      </div>
                      <div className="col-span-2">
                        <label className="block text-xs text-neutral-400 font-bold uppercase mb-1">Transfer Tax (%)</label>
                        <input
                          type="number"
                          value={transferTax}
                          onChange={(e) => setTransferTax(Number(e.target.value))}
                          className="w-full px-4 py-3 bg-neutral-50 border border-neutral-200 rounded-xl outline-none focus:border-indigo-500 transition-all"
                        />
                      </div>
                      <motion.button 
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() => updateWithdrawalLimits(minWithdrawal.toString(), maxWithdrawal.toString(), transferTax.toString())}
                        className="col-span-2 py-3 bg-indigo-600 text-white font-bold rounded-xl hover:bg-indigo-700 transition-all shadow-md"
                      >
                        Update Settings
                      </motion.button>
                    </div>
                  </motion.div>

                  {/* Ban User */}
                  <motion.div 
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.2 }}
                    className="bg-white p-6 rounded-3xl border border-neutral-200 shadow-sm md:col-span-2"
                  >
                    <div className="flex items-center gap-3 mb-4">
                      <Users className="text-rose-500" />
                      <h3 className="font-bold">User Management (Ban/Unban)</h3>
                    </div>
                    <div className="flex gap-3">
                      <input
                        type="text"
                        placeholder="Username to Ban/Unban"
                        value={banUsername}
                        onChange={(e) => setBanUsername(e.target.value)}
                        className="flex-1 px-4 py-3 bg-neutral-50 border border-neutral-200 rounded-xl outline-none focus:border-rose-500 transition-all"
                      />
                      <motion.button whileTap={{ scale: 0.95 }} onClick={() => handleBanUser(true)} className="px-6 py-3 bg-rose-600 text-white font-bold rounded-xl hover:bg-rose-700 transition-all">Ban</motion.button>
                      <motion.button whileTap={{ scale: 0.95 }} onClick={() => handleBanUser(false)} className="px-6 py-3 bg-emerald-600 text-white font-bold rounded-xl hover:bg-emerald-700 transition-all">Unban</motion.button>
                    </div>
                  </motion.div>

                  {/* Create Code */}
                  <motion.div 
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.3 }}
                    className="bg-white p-8 rounded-3xl border border-neutral-200 shadow-sm md:col-span-3"
                  >
                    <div className="flex items-center gap-3 mb-6">
                      <PlusCircle className="text-indigo-600" />
                      <h3 className="font-bold text-xl">Create Surprise Code</h3>
                    </div>
                    <form onSubmit={handleCreateCode} className="grid grid-cols-1 md:grid-cols-4 gap-4">
                      <input
                        type="text"
                        placeholder="Code Name"
                        required
                        value={newCode.code}
                        onChange={(e) => setNewCode({ ...newCode, code: e.target.value })}
                        className="px-4 py-3 bg-neutral-50 border border-neutral-200 rounded-xl outline-none focus:border-indigo-500 transition-all"
                      />
                      <input
                        type="number"
                        placeholder="Amount (₹)"
                        required
                        value={newCode.amount}
                        onChange={(e) => setNewCode({ ...newCode, amount: e.target.value })}
                        className="px-4 py-3 bg-neutral-50 border border-neutral-200 rounded-xl outline-none focus:border-indigo-500 transition-all"
                      />
                      <input
                        type="number"
                        placeholder="Max Claims"
                        required
                        value={newCode.maxClaims}
                        onChange={(e) => setNewCode({ ...newCode, maxClaims: e.target.value })}
                        className="px-4 py-3 bg-neutral-50 border border-neutral-200 rounded-xl outline-none focus:border-indigo-500 transition-all"
                      />
                      <motion.button 
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        className="bg-indigo-600 text-white font-bold rounded-xl hover:bg-indigo-700 transition-all shadow-md"
                      >
                        Create Code
                      </motion.button>
                    </form>
                  </motion.div>

                  {/* Stats & Codes List */}
                  <div className="bg-white p-8 rounded-3xl border border-neutral-200 shadow-sm md:col-span-3">
                    <h3 className="font-bold text-xl mb-6">Active Codes & Stats</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
                      <div className="p-4 bg-indigo-50 rounded-2xl">
                        <p className="text-xs text-indigo-400 font-bold uppercase tracking-wider mb-1">Total Users</p>
                        <p className="text-2xl font-black text-indigo-600">{adminStats?.usersCount || 0}</p>
                      </div>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left">
                        <thead>
                          <tr className="text-neutral-400 text-xs font-bold uppercase tracking-widest border-b border-neutral-100">
                            <th className="pb-4">Code</th>
                            <th className="pb-4">Amount</th>
                            <th className="pb-4">Claims</th>
                            <th className="pb-4">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-50">
                          {adminStats?.codes.map((c) => (
                            <tr key={c.code} className="text-sm">
                              <td className="py-4 font-mono font-bold">{c.code}</td>
                              <td className="py-4">₹{c.amount}</td>
                              <td className="py-4">{c.current_claims} / {c.max_claims}</td>
                              <td className="py-4">
                                <span className={`px-2 py-1 rounded-md text-[10px] font-bold uppercase ${c.current_claims >= c.max_claims ? 'bg-rose-100 text-rose-600' : 'bg-emerald-100 text-emerald-600'}`}>
                                  {c.current_claims >= c.max_claims ? 'Expired' : 'Active'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : view === 'profile' && user ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="max-w-2xl mx-auto"
          >
            <div className="bg-white rounded-[2.5rem] p-10 border border-neutral-200 shadow-2xl">
              <div className="flex flex-col items-center text-center mb-10">
                <div className="w-24 h-24 bg-indigo-600 rounded-full flex items-center justify-center text-white text-4xl font-black mb-4 shadow-xl shadow-indigo-100">
                  {user.username.charAt(0).toUpperCase()}
                </div>
                <h2 className="text-3xl font-black">{user.username}</h2>
                <p className="text-neutral-500">{firebaseUser?.email}</p>
                <div className="mt-4 px-4 py-2 bg-indigo-50 text-indigo-600 rounded-full text-sm font-bold uppercase tracking-wider">
                  Verified Member
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-10">
                <div className="p-6 bg-neutral-50 rounded-3xl border border-neutral-100">
                  <p className="text-xs text-neutral-400 font-bold uppercase tracking-widest mb-1">Account Balance</p>
                  <p className="text-2xl font-black text-neutral-900">₹{user.balance.toFixed(2)}</p>
                </div>
                <div className="p-6 bg-neutral-50 rounded-3xl border border-neutral-100">
                  <p className="text-xs text-neutral-400 font-bold uppercase tracking-widest mb-1">User ID</p>
                  <p className="text-sm font-mono font-bold text-neutral-600 truncate">{user.id}</p>
                </div>
              </div>

              <div className="space-y-4">
                <h3 className="font-bold text-lg px-2">Account Security</h3>
                <div className="p-4 bg-white border border-neutral-200 rounded-2xl flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-emerald-100 text-emerald-600 rounded-xl flex items-center justify-center">
                      <Shield size={20} />
                    </div>
                    <div>
                      <p className="font-bold text-sm">Two-Factor Auth</p>
                      <p className="text-xs text-neutral-500">Secured by Firebase</p>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-1 rounded-md uppercase">Active</span>
                </div>
                <div className="p-4 bg-white border border-neutral-200 rounded-2xl flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-indigo-100 text-indigo-600 rounded-xl flex items-center justify-center">
                      <Lock size={20} />
                    </div>
                    <div>
                      <p className="font-bold text-sm">Password</p>
                      <p className="text-xs text-neutral-500">Last changed recently</p>
                    </div>
                  </div>
                  <button className="text-xs font-bold text-indigo-600 hover:underline">Change</button>
                </div>
              </div>

                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => setView('dashboard')}
                  className="w-full mt-10 py-4 bg-neutral-900 text-white font-bold rounded-2xl hover:bg-black transition-all shadow-xl flex items-center justify-center gap-2"
                >
                  <LayoutDashboard size={18} />
                  Back to Dashboard
                </motion.button>
            </div>
          </motion.div>
        ) : view === 'dashboard' && user ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Balance Card */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="md:col-span-1 bg-indigo-600 rounded-3xl p-8 text-white shadow-xl shadow-indigo-100 relative overflow-hidden"
            >
              <div className="relative z-10">
                <div className="flex items-center gap-2 mb-4 opacity-80">
                  <Wallet size={20} />
                  <span className="text-sm font-medium uppercase tracking-widest">Current Balance</span>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-5xl font-bold tracking-tighter">{user.balance.toFixed(2)}</span>
                  <span className="text-xl font-medium opacity-80">RS</span>
                </div>
              </div>
              <div className="absolute -right-8 -bottom-8 opacity-10">
                <Coins size={160} />
              </div>
            </motion.div>

            {/* Special Code Section */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className="md:col-span-2 bg-white rounded-3xl p-8 border border-neutral-200 shadow-sm"
            >
              <div className="flex items-center gap-3 mb-6">
                <div className="w-12 h-12 bg-amber-100 text-amber-600 rounded-2xl flex items-center justify-center">
                  <Gift size={24} />
                </div>
                <div>
                  <h2 className="text-xl font-bold">Redeem Special Code</h2>
                  <p className="text-neutral-500 text-sm">Enter your secret code to claim your surprise reward!</p>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  placeholder="Enter code"
                  value={specialCode}
                  onChange={(e) => setSpecialCode(e.target.value)}
                  className="flex-1 px-5 py-4 bg-neutral-100 border-transparent focus:bg-white focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 rounded-2xl outline-none transition-all font-mono tracking-wider"
                />
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={handleRedeem}
                  disabled={loading || !specialCode}
                  className="px-8 py-4 bg-indigo-600 text-white font-bold rounded-2xl hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-lg shadow-indigo-100 active:scale-95"
                >
                  {loading ? 'Redeeming...' : 'Claim Reward'}
                </motion.button>
              </div>
            </motion.div>

            {/* P2P Transfer Section */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.15 }}
              className="md:col-span-3 bg-white rounded-3xl p-8 border border-neutral-200 shadow-sm"
            >
              <div className="flex items-center gap-3 mb-8">
                <div className="w-12 h-12 bg-indigo-100 text-indigo-600 rounded-2xl flex items-center justify-center">
                  <ArrowRight size={24} />
                </div>
                <div>
                  <h2 className="text-xl font-bold">Transfer to User</h2>
                  <p className="text-neutral-500 text-sm">Send money to another user instantly using their username.</p>
                  <div className="mt-2">
                    <span className="text-xs font-bold text-rose-600 bg-rose-50 px-2 py-1 rounded-md">Transfer Tax: {transferTax}%</span>
                  </div>
                </div>
              </div>
              
              <form onSubmit={handleTransfer} className="max-w-md space-y-6">
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-semibold text-neutral-700 mb-2">Recipient Username</label>
                    <input
                      type="text"
                      placeholder="Enter username"
                      value={transferRecipient}
                      onChange={(e) => setTransferRecipient(e.target.value)}
                      className="w-full px-5 py-4 bg-neutral-50 border border-neutral-200 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 rounded-2xl outline-none transition-all font-medium"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-neutral-700 mb-2">Transfer Amount (₹)</label>
                    <div className="relative">
                      <input
                        type="number"
                        step="0.01"
                        placeholder="0.00"
                        value={transferAmount}
                        onChange={(e) => setTransferAmount(e.target.value)}
                        className="w-full pl-12 pr-5 py-4 bg-neutral-50 border border-neutral-200 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 rounded-2xl outline-none transition-all font-semibold text-lg"
                      />
                      <div className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400 font-bold">₹</div>
                    </div>
                    {transferAmount && !isNaN(parseFloat(transferAmount)) && (
                      <p className="mt-2 text-xs text-neutral-500">
                        Total deduction: ₹{(parseFloat(transferAmount) * (1 + transferTax/100)).toFixed(2)} (incl. {transferTax}% tax)
                      </p>
                    )}
                  </div>
                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    type="submit"
                    disabled={loading || !transferAmount || !transferRecipient}
                    className="w-full py-4 bg-indigo-600 text-white font-bold rounded-2xl hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-xl active:scale-95 flex items-center justify-center gap-2"
                  >
                    {loading ? 'Processing...' : 'Transfer Now'}
                    <ArrowRight size={18} />
                  </motion.button>
                </div>
              </form>
            </motion.div>

            {/* Withdrawal Section */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
              className="md:col-span-3 bg-white rounded-3xl p-8 border border-neutral-200 shadow-sm"
            >
              <div className="flex flex-col md:flex-row items-center justify-between gap-6">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-2xl flex items-center justify-center">
                    <Wallet size={24} />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold">Withdraw Funds</h2>
                    <p className="text-neutral-500 text-sm">Transfer your earnings to your preferred account.</p>
                  </div>
                </div>
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => setView('withdrawal')}
                  className="w-full md:w-auto px-10 py-4 bg-neutral-900 text-white font-bold rounded-2xl hover:bg-black transition-all shadow-xl active:scale-95 flex items-center justify-center gap-2"
                >
                  Withdraw Money
                  <ArrowRight size={18} />
                </motion.button>
              </div>
            </motion.div>
          </div>
        ) : view === 'withdrawal' && user ? (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="max-w-4xl mx-auto"
          >
            <div className="flex items-center gap-4 mb-8">
              <motion.button 
                whileHover={{ scale: 1.1, x: -5 }}
                whileTap={{ scale: 0.9 }}
                onClick={() => {
                  setView('dashboard');
                  setWithdrawalMethod(null);
                  setWithdrawalError(null);
                }}
                className="p-3 bg-white rounded-2xl border border-neutral-200 hover:bg-neutral-50 transition-all shadow-sm"
              >
                <ArrowRight size={20} className="rotate-180" />
              </motion.button>
              <div>
                <h2 className="text-3xl font-black">Withdraw Funds</h2>
                <p className="text-neutral-500">Choose your preferred withdrawal method</p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
              {[
                { id: 'ultra', name: 'Ultra Pay', icon: <Zap size={24} />, color: 'bg-amber-500', desc: 'Fast & Secure' },
                { id: 'vsv', name: 'VSV', icon: <Shield size={24} />, color: 'bg-indigo-600', desc: 'Direct Transfer' },
                { id: 'upi', name: 'UPI', icon: <Smartphone size={24} />, color: 'bg-emerald-500', desc: 'Instant UPI' },
                { id: 'more', name: 'More Coming', icon: <Plus size={24} />, color: 'bg-neutral-200', desc: 'Stay Tuned', disabled: true },
              ].map((method, idx) => (
                <motion.button
                  key={method.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.1 }}
                  whileHover={method.disabled ? {} : { scale: 1.03, y: -5 }}
                  whileTap={method.disabled ? {} : { scale: 0.97 }}
                  disabled={method.disabled || !!withdrawalError}
                  onClick={() => {
                    setWithdrawalMethod(method.id as any);
                    setWithdrawalError(null);
                  }}
                  className={`p-8 rounded-[2.5rem] border-2 text-left transition-all relative overflow-hidden group ${
                    withdrawalMethod === method.id 
                      ? 'border-indigo-600 bg-indigo-50/30 ring-4 ring-indigo-600/5' 
                      : 'border-neutral-100 bg-white hover:border-neutral-200'
                  } ${method.disabled || !!withdrawalError ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                  <div className={`w-14 h-14 ${method.color} rounded-2xl flex items-center justify-center text-white mb-6 shadow-lg group-hover:scale-110 transition-transform`}>
                    {method.icon}
                  </div>
                  <h3 className="text-xl font-black mb-1">{method.name}</h3>
                  <p className="text-neutral-500 text-sm font-medium">{method.desc}</p>
                  {withdrawalMethod === method.id && (
                    <div className="absolute top-6 right-6 w-6 h-6 bg-indigo-600 rounded-full flex items-center justify-center text-white">
                      <CheckCircle2 size={14} />
                    </div>
                  )}
                </motion.button>
              ))}
            </div>

            {withdrawalError ? (
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className="bg-white rounded-[2.5rem] p-12 border border-rose-100 shadow-2xl text-center"
              >
                <div className="w-20 h-20 bg-rose-50 rounded-3xl flex items-center justify-center text-rose-500 mx-auto mb-8">
                  <AlertCircle size={40} />
                </div>
                <h3 className="text-2xl font-black text-neutral-900 mb-4">Withdrawal Failed</h3>
                <p className="text-neutral-500 mb-10 max-w-md mx-auto leading-relaxed">
                  {withdrawalError}
                </p>
                <div className="flex flex-col sm:flex-row gap-4 justify-center">
                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => setWithdrawalError(null)}
                    className="px-8 py-4 bg-indigo-600 text-white font-bold rounded-2xl hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100 flex items-center justify-center gap-2"
                  >
                    <RefreshCw size={18} />
                    Try Again
                  </motion.button>
                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => {
                      setView('dashboard');
                      setWithdrawalError(null);
                      setWithdrawalMethod(null);
                    }}
                    className="px-8 py-4 bg-neutral-100 text-neutral-600 font-bold rounded-2xl hover:bg-neutral-200 transition-all flex items-center justify-center gap-2"
                  >
                    Go to Dashboard
                  </motion.button>
                </div>
              </motion.div>
            ) : withdrawalMethod && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-white rounded-[2.5rem] p-10 border border-neutral-200 shadow-2xl"
              >
                <div className="flex items-center gap-4 mb-8">
                  <div className="w-12 h-12 bg-neutral-100 rounded-2xl flex items-center justify-center">
                    {withdrawalMethod === 'ultra' ? <Zap className="text-amber-500" /> : 
                     withdrawalMethod === 'vsv' ? <Shield className="text-indigo-600" /> : 
                     <Smartphone className="text-emerald-500" />}
                  </div>
                  <h3 className="text-2xl font-black">Withdraw via {withdrawalMethod.toUpperCase()}</h3>
                </div>

                <form onSubmit={handleWithdraw} className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <label className="text-sm font-bold text-neutral-700 ml-1">Account Number / ID</label>
                      <input
                        type="text"
                        required
                        placeholder={`Enter your ${withdrawalMethod.toUpperCase()} details`}
                        value={withdrawalNumber}
                        onChange={(e) => setWithdrawalNumber(e.target.value)}
                        className="w-full px-6 py-4 bg-neutral-50 border border-neutral-200 rounded-2xl outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition-all font-medium"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-bold text-neutral-700 ml-1">Amount (₹)</label>
                      <div className="relative">
                        <input
                          type="number"
                          required
                          min="2"
                          step="0.01"
                          placeholder="0.00"
                          value={withdrawAmount}
                          onChange={(e) => setWithdrawAmount(e.target.value)}
                          className="w-full pl-12 pr-6 py-4 bg-neutral-50 border border-neutral-200 rounded-2xl outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition-all font-bold text-lg"
                        />
                        <div className="absolute left-5 top-1/2 -translate-y-1/2 text-neutral-400 font-bold">₹</div>
                      </div>
                      <p className="text-xs text-neutral-400 ml-1">Min withdrawal: ₹2.00</p>
                    </div>
                  </div>

                  <div className="p-6 bg-indigo-50 rounded-3xl border border-indigo-100">
                    <div className="flex justify-between items-center mb-2">
                      <span className="text-neutral-600 font-medium">Available Balance</span>
                      <span className="font-bold">₹{user.balance.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between items-center text-indigo-600 font-black text-lg">
                      <span>Total Withdrawal</span>
                      <span>₹{withdrawAmount || '0.00'}</span>
                    </div>
                  </div>

                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    type="submit"
                    disabled={loading || !withdrawAmount || !withdrawalNumber}
                    className="w-full py-5 bg-neutral-900 text-white font-black rounded-2xl hover:bg-black transition-all shadow-xl shadow-neutral-200 flex items-center justify-center gap-3 disabled:opacity-50"
                  >
                    {loading ? 'Processing...' : 'Confirm Withdrawal'}
                    <ArrowRight size={20} />
                  </motion.button>
                </form>
              </motion.div>
            )}
          </motion.div>
        ) : (
          <div className="max-w-md mx-auto mt-12">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="bg-white rounded-[2.5rem] p-10 border border-neutral-200 shadow-2xl shadow-neutral-200/50"
            >
              <div className="text-center mb-10">
                <h2 className="text-3xl font-black tracking-tight mb-2">
                  {view === 'login' ? 'Welcome Back' : 'Create Account'}
                </h2>
                <p className="text-neutral-500">
                  {view === 'login' 
                    ? 'Login to access your KPG rewards dashboard.' 
                    : 'Join KPG SURPRISE and start earning today.'}
                </p>
              </div>

              <form onSubmit={view === 'login' ? handleLogin : handleRegister} className="space-y-5">
                <div className="space-y-2">
                  <label className="text-sm font-bold text-neutral-700 ml-1">Email Address</label>
                  <div className="relative">
                    <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" size={18} />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full pl-12 pr-5 py-4 bg-neutral-50 border border-neutral-200 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 rounded-2xl outline-none transition-all"
                      placeholder="Enter your email"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-bold text-neutral-700 ml-1">Password</label>
                  <div className="relative">
                    <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" size={18} />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full pl-12 pr-5 py-4 bg-neutral-50 border border-neutral-200 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 rounded-2xl outline-none transition-all"
                      placeholder="••••••••"
                    />
                  </div>
                </div>

                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  type="submit"
                  disabled={loading}
                  className="w-full py-4 bg-indigo-600 text-white font-bold rounded-2xl hover:bg-indigo-700 shadow-lg shadow-indigo-100 transition-all active:scale-95 mt-4"
                >
                  {loading ? 'Please wait...' : (view === 'login' ? 'Sign In' : 'Register Now')}
                </motion.button>
              </form>

              <div className="mt-8 text-center">
                <button
                  onClick={() => setView(view === 'login' ? 'register' : 'login')}
                  className="text-sm font-semibold text-neutral-500 hover:text-indigo-600 transition-colors"
                >
                  {view === 'login' 
                    ? "Don't have an account? Register" 
                    : "Already have an account? Login"}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </main>

      <footer className="max-w-5xl mx-auto px-4 py-12 border-t border-neutral-200 mt-12">
        <div className="flex flex-col md:flex-row justify-between items-center gap-6">
          <div className="flex items-center gap-2 opacity-50">
            <Gift size={18} />
            <span className="text-sm font-bold tracking-tight">KPG SURPRISE</span>
          </div>
          <div className="flex gap-8">
            <a href="#" className="text-xs font-bold text-neutral-400 hover:text-neutral-900 uppercase tracking-widest">Terms</a>
            <a href="#" className="text-xs font-bold text-neutral-400 hover:text-neutral-900 uppercase tracking-widest">Privacy</a>
            <a href="#" className="text-xs font-bold text-neutral-400 hover:text-neutral-900 uppercase tracking-widest">Support</a>
          </div>
          <p className="text-xs text-neutral-400 font-medium">
            © 2024 KPG SURPRISE. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  );
}
