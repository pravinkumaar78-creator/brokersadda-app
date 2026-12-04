import React, { useState } from 'react';
import { Menu, X, LogOut, ShieldCheck, Briefcase, UserCheck } from 'lucide-react';
import { SessionUser } from '../types/domain.ts';
import { BrandWordmark } from './BrandChrome.tsx';

export type AppRoute =
  | { page: 'home' }
  | {
      page: 'explore';
      stateId?: string;
      cityId?: string;
      subLocationId?: string;
      categoryId?: string;
      configuration?: string;
      budgetRange?: string;
      q?: string;
      locality?: string;
      locationLabel?: string;
      lat?: number;
      lng?: number;
      radiusKm?: number;
      view?: 'list' | 'map';
    }
  | { page: 'categories' }
  | { page: 'cities' }
  | { page: 'property'; id: string }
  | { page: 'insights'; articleSlug?: string }
  | { page: 'about' }
  | { page: 'realtor-register' }
  | { page: 'realtor-dashboard' }
  | { page: 'admin-dashboard' }
  | { page: 'legal'; doc: 'privacy' | 'terms' | 'disclaimer' | 'cookies' | 'grievance' | 'faqs' | 'guidelines' | 'contact' };

interface HeaderProps {
  route: AppRoute;
  onNavigate: (next: AppRoute) => void;
  user: SessionUser | null;
  onOpenAuth: (defaultTab?: 'client' | 'realtor' | 'admin') => void;
  onLogout: () => void;
}

export function Header({ route, onNavigate, user, onOpenAuth, onLogout }: HeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const go = (next: AppRoute) => {
    setMobileOpen(false);
    onNavigate(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navLinkClass = (active: boolean) =>
    `text-sm font-medium whitespace-nowrap shrink-0 transition-colors pb-0.5 ${
      active
        ? 'text-[#263B59] border-b border-[#C8A96B]'
        : 'text-[#78818C] hover:text-[#263B59]'
    }`;

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-[#E8EBEF]">
      <div className="max-w-[1280px] mx-auto px-5 md:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => go({ page: 'home' })}
          className="focus-visible:outline-2 focus-visible:outline-[#263B59] focus-visible:outline-offset-4"
          aria-label="BrokersAdda.in Home"
        >
          <BrandWordmark />
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav aria-label="Primary Navigation" className="hidden lg:flex items-center gap-7">
          <button type="button" onClick={() => go({ page: 'home' })} className={navLinkClass(route.page === 'home')}>
            Home
          </button>
          <button type="button" onClick={() => go({ page: 'explore' })} className={navLinkClass(route.page === 'explore' || route.page === 'property')}>
            Explore Properties
          </button>
          <button type="button" onClick={() => go({ page: 'categories' })} className={navLinkClass(route.page === 'categories')}>
            Categories
          </button>
          <button type="button" onClick={() => go({ page: 'cities' })} className={navLinkClass(route.page === 'cities')}>
            Cities
          </button>
          <button type="button" onClick={() => go({ page: 'insights' })} className={navLinkClass(route.page === 'insights')}>
            Insights
          </button>
          <button type="button" onClick={() => go({ page: 'about' })} className={navLinkClass(route.page === 'about')}>
            About
          </button>
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="hidden lg:flex items-center gap-3 shrink-0">
          {!user ? (
            <button
              type="button"
              onClick={() => onOpenAuth('client')}
              className="px-4 py-2 text-xs font-medium text-white bg-[#263B59] hover:bg-[#1c2d45] transition-colors whitespace-nowrap shrink-0"
            >
              Login / Register
            </button>
          ) : (
            <div className="flex items-center gap-3 shrink-0">
              {(user.role === 'super_admin' || user.role === 'admin') && (
                <button
                  type="button"
                  onClick={() => go({ page: 'admin-dashboard' })}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#263B59] hover:bg-[#1c2d45] transition-colors whitespace-nowrap shrink-0"
                >
                  <ShieldCheck className="w-3.5 h-3.5" /> Admin Panel
                </button>
              )}
              {user.role === 'realtor' && (
                <button
                  type="button"
                  onClick={() => go({ page: 'realtor-dashboard' })}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#263B59] hover:bg-[#1c2d45] transition-colors whitespace-nowrap shrink-0"
                >
                  <Briefcase className="w-3.5 h-3.5" /> Realtor Portal
                </button>
              )}
              {user.role === 'client' && (
                <button
                  type="button"
                  onClick={() => go({ page: 'explore' })}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#263B59] border border-[#E8EBEF] hover:border-[#263B59] transition-colors whitespace-nowrap shrink-0"
                >
                  <UserCheck className="w-3.5 h-3.5 text-[#26845B]" /> {user.name.split(' ')[0]}
                </button>
              )}
              <button
                type="button"
                onClick={onLogout}
                aria-label="Sign out"
                title="Sign out"
                className="p-2 text-[#78818C] hover:text-[#252B33] transition-colors"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {/* Mobile Menu Trigger */}
        <button
          type="button"
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-label="Toggle Menu"
          className="lg:hidden p-2 text-[#263B59]"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-[#E8EBEF] bg-white px-5 py-5 space-y-4">
          <div className="flex flex-col space-y-3 text-sm font-medium">
            <button type="button" onClick={() => go({ page: 'home' })} className="text-left py-1 text-[#252B33]">Home</button>
            <button type="button" onClick={() => go({ page: 'explore' })} className="text-left py-1 text-[#252B33]">Explore Properties</button>
            <button type="button" onClick={() => go({ page: 'categories' })} className="text-left py-1 text-[#252B33]">Property Categories</button>
            <button type="button" onClick={() => go({ page: 'cities' })} className="text-left py-1 text-[#252B33]">Cities</button>
            <button type="button" onClick={() => go({ page: 'insights' })} className="text-left py-1 text-[#252B33]">Property Insights</button>
            <button type="button" onClick={() => go({ page: 'about' })} className="text-left py-1 text-[#252B33]">About Us</button>
            <button type="button" onClick={() => go({ page: 'realtor-register' })} className="text-left py-1 text-[#263B59]">Register as Realtor</button>
          </div>
          <div className="pt-3 border-t border-[#E8EBEF] flex flex-col gap-2">
            {!user ? (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onOpenAuth('client');
                }}
                className="w-full py-2.5 text-sm font-medium text-white bg-[#263B59]"
              >
                Login / Register
              </button>
            ) : (
              <>
                {(user.role === 'super_admin' || user.role === 'admin') && (
                  <button type="button" onClick={() => go({ page: 'admin-dashboard' })} className="w-full py-2.5 text-sm font-medium text-white bg-[#263B59]">
                    Open Admin Panel
                  </button>
                )}
                {user.role === 'realtor' && (
                  <button type="button" onClick={() => go({ page: 'realtor-dashboard' })} className="w-full py-2.5 text-sm font-medium text-white bg-[#263B59]">
                    Open Realtor Dashboard
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onLogout();
                  }}
                  className="w-full py-2.5 text-sm font-medium text-[#78818C] border border-[#E8EBEF]"
                >
                  Sign Out ({user.name})
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
