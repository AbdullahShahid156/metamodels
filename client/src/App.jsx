import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AnimatePresence, motion } from 'framer-motion';
import { AuthProvider } from './context/AuthContext';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import ErrorBoundary from './components/layout/ErrorBoundary';
import { ScrollToTop } from './components/layout/ScrollToTop';
import { ProtectedRoute } from './components/auth/ProtectedRoute';

// Pages are split into separate chunks so the first paint stays small.
const Landing = lazy(() => import('./pages/Landing').then((m) => ({ default: m.Landing })));
const Auth = lazy(() => import('./pages/Auth').then((m) => ({ default: m.Auth })));
const Marketplace = lazy(() => import('./pages/Marketplace').then((m) => ({ default: m.Marketplace })));
const ModelDetail = lazy(() => import('./pages/ModelDetail').then((m) => ({ default: m.ModelDetail })));
const Checkout = lazy(() => import('./pages/Checkout').then((m) => ({ default: m.Checkout })));
const MyPurchases = lazy(() => import('./pages/MyPurchases').then((m) => ({ default: m.MyPurchases })));
const SellerDashboard = lazy(() => import('./pages/SellerDashboard').then((m) => ({ default: m.SellerDashboard })));
const UserProfile = lazy(() => import('./pages/UserProfile').then((m) => ({ default: m.UserProfile })));
const NotFound = lazy(() => import('./pages/NotFound').then((m) => ({ default: m.NotFound })));
const CreateListing = lazy(() => import('./pages/CreateListing').then((m) => ({ default: m.CreateListing })));
const ManageListings = lazy(() => import('./pages/ManageListings').then((m) => ({ default: m.ManageListings })));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard').then((m) => ({ default: m.AdminDashboard })));

const ApiKeyManager = () => (
  <div className="p-20 text-center text-[#6B7280]">API Key Manager Coming Soon</div>
);

const PageLoader = () => (
  <div className="h-[70vh] flex items-center justify-center">
    <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-[#E2B340]" />
  </div>
);

const pageVariants = {
  initial: { opacity: 0, scale: 0.98, filter: 'blur(6px)' },
  animate: {
    opacity: 1,
    scale: 1,
    filter: 'blur(0px)',
    transition: {
      duration: 0.5,
      ease: [0.25, 0.46, 0.45, 0.94],
      scale: { type: 'spring', stiffness: 300, damping: 30 }
    }
  },
  exit: {
    opacity: 0,
    scale: 0.98,
    filter: 'blur(4px)',
    transition: { duration: 0.3, ease: [0.25, 0.46, 0.45, 0.94] }
  }
};

const AnimatedRoutes = () => {
  const location = useLocation();

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={location.pathname}
        variants={pageVariants}
        initial="initial"
        animate="animate"
        exit="exit"
        style={{ width: '100%' }}
      >
        <Suspense fallback={<PageLoader />}>
          <Routes location={location} key={location.pathname}>
            <Route path="/" element={<Landing />} />
            <Route path="/auth" element={<Auth />} />
            <Route path="/marketplace" element={<Marketplace />} />
            <Route path="/model/:slug" element={<ModelDetail />} />

            {/* Admin only */}
            <Route element={<ProtectedRoute requiredRole="admin" />}>
              <Route path="/admin" element={<AdminDashboard />} />
            </Route>

            {/* Buyer routes (any signed-in account can buy) */}
            <Route element={<ProtectedRoute />}>
              <Route path="/checkout/:id" element={<Checkout />} />
              <Route path="/purchases" element={<MyPurchases />} />
              <Route path="/profile" element={<UserProfile />} />
            </Route>

            {/* Seller routes */}
            <Route element={<ProtectedRoute requiredRole="seller" />}>
              <Route path="/seller/dashboard" element={<SellerDashboard />} />
              <Route path="/seller/create" element={<CreateListing />} />
              <Route path="/seller/listings" element={<ManageListings />} />
              <Route path="/seller/keys" element={<ApiKeyManager />} />
            </Route>

            {/* 404 */}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </motion.div>
    </AnimatePresence>
  );
};

function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <ScrollToTop />
          <div className="min-h-screen flex flex-col bg-[#0C0F1A]">
            <Navbar />
            <main className="flex-1 flex flex-col relative w-full pt-16">
              <AnimatedRoutes />
            </main>
            <Footer />
          </div>
          <Toaster
            position="bottom-right"
            toastOptions={{
              style: {
                background: '#1C2035',
                color: '#F5F5F0',
                border: '1px solid rgba(255,255,255,0.06)',
                borderRadius: '12px',
                fontSize: '14px',
                boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
              }
            }}
          />
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;
