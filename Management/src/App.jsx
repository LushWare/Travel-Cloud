import { useEffect } from "react";
import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";
import apiService from "./services/api";
import { Toaster } from "@/components/ui/toast";
import Sidebar from "./pages/Sidebar";
import Analytics from "./pages/Analytics";
import LeadManagement from "./pages/LeadManagement";
import ItineraryGeneration from "./pages/ItineraryGeneration";
import FlightSearch from "./pages/FlightSearch";
import HotelSearch from "./pages/HotelSearch";
import HotelPaymentReturn from "./pages/HotelPaymentReturn";
import BillingInvoicing from "./pages/BillingInvoicing";
import UserManagement from "./pages/UserManagement";
import CareerManagement from "./pages/CareerManagement";
import OrganizationSettings from "./pages/OrganizationSettings";
import AIInsights from "./pages/AIInsights";
import Login from "./pages/Login";
import SalesRepLogin from "./pages/SalesRepLogin";
import SalesRepLoginOTP from "./pages/SalesRepLoginOTP";
import ResetPassword from "./pages/ResetPassword";
import ProtectedRoute from "./components/ProtectedRoute";
import HomeRoute from "./components/HomeRoute";
import VisitedPageCache from "./components/VisitedPageCache";
import { useAuth } from "./contexts/AuthContext";
import { NotificationProvider } from "./features/notifications/NotificationProvider";
import { ADMIN_PAGE_PERMISSIONS, adminPageAllowed } from "./lib/pageAccess";

function AppContent() {
  const { isAuthenticated, loading, user } = useAuth();
  const userId = user?.id || user?._id;
  useEffect(() => {
    if (!isAuthenticated || !userId) return;
    void apiService.warmCache();
  }, [isAuthenticated, userId]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="text-center">
          <div className="mb-4">
            <svg
              className="animate-spin h-12 w-12 text-primary mx-auto"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              ></circle>
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              ></path>
            </svg>
          </div>
          <p className="text-gray-600">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/sales-rep-login" element={<SalesRepLogin />} />
      <Route path="/sales-rep-login-otp" element={<SalesRepLoginOTP />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      
      <Route
        path="/*"
        element={
          isAuthenticated ? (
            <NotificationProvider>
            <div className="flex h-screen bg-background">
              <Sidebar />
              <div className="flex-1 overflow-auto min-w-0">
                <VisitedPageCache pages={[
                  {
                    path: "/",
                    element: <HomeRoute />,
                    keepAlive: user?.role !== "salesRep" && adminPageAllowed(user, ADMIN_PAGE_PERMISSIONS.dashboard),
                  },
                  {
                    path: "/analytics",
                    element: (
                      <ProtectedRoute adminPermission={ADMIN_PAGE_PERMISSIONS.analytics}>
                        <Analytics />
                      </ProtectedRoute>
                    ),
                  },
                  {
                    path: "/leads",
                    element: (
                      <ProtectedRoute adminPermission={ADMIN_PAGE_PERMISSIONS.leads}>
                        <LeadManagement />
                      </ProtectedRoute>
                    ),
                  },
                  {
                    path: "/packages",
                    element: (
                      <ProtectedRoute adminPermission={ADMIN_PAGE_PERMISSIONS.packages}>
                        <ItineraryGeneration />
                      </ProtectedRoute>
                    ),
                  },
                  {
                    path: "/flights",
                    element: (
                      <ProtectedRoute adminPermission={ADMIN_PAGE_PERMISSIONS.flights}>
                        <FlightSearch />
                      </ProtectedRoute>
                    ),
                  },
                  {
                    path: "/hotels",
                    element: (
                      <ProtectedRoute adminPermission={ADMIN_PAGE_PERMISSIONS.hotels}>
                        <HotelSearch />
                      </ProtectedRoute>
                    ),
                  },
                  { path: "/hotel-payment", element: <HotelPaymentReturn />, keepAlive: false },
                  {
                    path: "/billing",
                    element: (
                      <ProtectedRoute adminPermission={ADMIN_PAGE_PERMISSIONS.billing}>
                        <BillingInvoicing />
                      </ProtectedRoute>
                    ),
                  },
                  {
                    path: "/ai-insights",
                    element: (
                      <ProtectedRoute adminPermission={ADMIN_PAGE_PERMISSIONS.aiInsights}>
                        <AIInsights />
                      </ProtectedRoute>
                    ),
                  },
                  {
                    path: "/users",
                    element: (
                      <ProtectedRoute requiredRoles={["admin", "superAdmin"]} adminPermission={ADMIN_PAGE_PERMISSIONS.users}>
                        <UserManagement />
                      </ProtectedRoute>
                    ),
                  },
                  {
                    path: "/career",
                    element: (
                      <ProtectedRoute requiredRoles={["admin", "superAdmin"]} adminPermission={ADMIN_PAGE_PERMISSIONS.careers}>
                        <CareerManagement />
                      </ProtectedRoute>
                    ),
                  },
                  {
                    path: "/settings",
                    element: (
                      <ProtectedRoute requiredRoles={["admin", "superAdmin"]} adminPermission={ADMIN_PAGE_PERMISSIONS.settings}>
                        <OrganizationSettings />
                      </ProtectedRoute>
                    ),
                  },
                ]} />
              </div>
            </div>
            </NotificationProvider>
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />
    </Routes>
  );
}

function App() {
  return (
    <>
      <Router 
        future={{ 
          v7_startTransition: true,
          v7_relativeSplatPath: true 
        }}
      >
        <AppContent />
      </Router>
      <Toaster timeout={4000} />
    </>
  );
}

export default App;
