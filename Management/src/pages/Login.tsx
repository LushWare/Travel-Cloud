import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import toast from '@/lib/toast';
import { Eye, EyeOff, Mail, Lock, ArrowRight, Loader2 } from 'lucide-react';
import BRANDING from '../config/branding';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

// Only show test credentials in development when explicitly enabled
const showTestCredentials = import.meta.env.VITE_SHOW_TEST_CREDENTIALS === 'true';

export default function Login() {
  const navigate = useNavigate();
  const { login, loading } = useAuth();

  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });

  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const validateForm = () => {
    if (!formData.email.trim()) {
      toast.error('Email is required');
      return false;
    }

    if (!formData.email.includes('@')) {
      toast.error('Please enter a valid email address');
      return false;
    }

    if (!formData.password) {
      toast.error('Password is required');
      return false;
    }

    if (formData.password.length < 6) {
      toast.error('Password must be at least 6 characters');
      return false;
    }

    return true;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!validateForm()) {
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await login(formData.email, formData.password);

      if (result === 'otp-required') {
        navigate('/sales-rep-login-otp');
      } else if (result === 'password-reset-required') {
        navigate('/reset-password');
      } else if (result === true) {
        navigate('/');
      }
    } catch (error) {
      const errorMessage =
        (error as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Login failed. Please try again.';
      toast.error(errorMessage);
      console.error('Login error:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-white px-4 py-10 sm:px-6 lg:px-8 dark:bg-background">
      <div className="w-full max-w-md">
        <section
          aria-labelledby="login-heading"
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-900/5 sm:p-8 dark:border-border dark:bg-card dark:shadow-black/20"
        >
          <div className="flex items-center justify-center gap-3">
            <img
              src="/logo.jpeg"
              alt="Lushware"
              className="h-14 w-14 shrink-0 rounded-lg border border-slate-100 bg-white object-contain p-1"
            />
            <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
             Travel Cloud
            </h1>
          </div>
          <div className="text-center mb-6">
            <p className="text-sm text-muted-foreground mt-2">Managemnt Portal</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
           <h2 className="font-heading text-xl font-semibold text-foreground mb-6">Sign In</h2>
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-foreground mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                <Input
                  id="email"
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  placeholder="you@example.com"
                  className="h-11 pl-9"
                  disabled={isSubmitting || loading}
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-medium text-foreground mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  placeholder="********"
                  className="h-11 pl-9 pr-9"
                  disabled={isSubmitting || loading}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                  disabled={isSubmitting || loading}
                  aria-label={showPassword ? 'Hide input' : 'Show input'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              disabled={isSubmitting || loading}
              className="h-11 w-full gap-2 bg-primary text-primary-foreground hover:bg-primary/80"
            >
              {isSubmitting || loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Signing in...
                </>
              ) : (
                <>
                  Sign In
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </Button>
          </form>

          <div className="mt-6 pt-6 border-t border-border">
            <p className="text-center text-xs text-muted-foreground">
              Authorized personnel only. All access is monitored.
            </p>
            <p className="text-center text-sm text-muted-foreground mt-3">
              Sales Rep?{' '}
              <a href="/sales-rep-login" className="text-primary hover:underline font-medium">
                Login with OTP &rarr;
              </a>
            </p>
          </div>
        </section>

        {showTestCredentials && (
          <div className="mt-6 rounded-lg p-4 border border-warning/30 bg-warning/10">
            <div className="flex items-center gap-2 mb-3">
              <div className="w-5 h-5 rounded-md bg-warning flex items-center justify-center text-xs text-warning-foreground">
                🔑
              </div>
              <p className="text-sm text-warning font-semibold">
                Development Credentials
              </p>
            </div>
            <div className="grid gap-3 text-xs">
              <div className="p-3 bg-card rounded-lg border border-border">
                <p className="font-semibold text-foreground mb-1">Super Admin</p>
                <p className="text-muted-foreground">
                  Email: <code className="bg-muted px-1.5 py-0.5 rounded text-foreground">admin@lushware.com</code>
                </p>
                <p className="text-muted-foreground mt-1">
                  Pass: <code className="bg-muted px-1.5 py-0.5 rounded text-foreground">Admin@123456</code>
                </p>
              </div>
              <div className="p-3 bg-card rounded-lg border border-border">
                <p className="font-semibold text-foreground mb-1">Sales Rep</p>
                <p className="text-muted-foreground">
                  Email: <code className="bg-muted px-1.5 py-0.5 rounded text-foreground">ravish@gmail.com</code>
                </p>
                <p className="text-muted-foreground mt-1">
                  Pass: <code className="bg-muted px-1.5 py-0.5 rounded text-foreground">Sales@123456</code>
                </p>
              </div>
            </div>
          </div>
        )}

        <p className="text-center text-xs text-muted-foreground mt-6">
          &copy; {new Date().getFullYear()} {BRANDING.company.name}. All rights reserved.
        </p>
      </div>
    </div>
  );
}
