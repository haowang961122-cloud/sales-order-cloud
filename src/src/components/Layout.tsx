import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { FilePlus2, ReceiptText, Package, Users, Smartphone } from 'lucide-react';
import { cn } from '@/lib/utils';
import { isCloudMode, isLocalDesktop } from '@/data/sharedSnapshot';
import { AccessSettingsDialog } from '@/components/AccessSettingsDialog';

const NAV_ITEMS = [
  { path: '/', label: '新建销售单', mobileLabel: '新建', end: true, icon: FilePlus2 },
  { path: '/orders', label: '历史订单', mobileLabel: '历史', end: false, icon: ReceiptText },
  { path: '/customers', label: '客户档案', mobileLabel: '客户', end: false, icon: Users },
  { path: '/products', label: '库存商品', mobileLabel: '商品', end: false, icon: Package },
];

export const Layout = () => {
  const localDesktop = isLocalDesktop();
  const cloudMode = isCloudMode();
  const [accessOpen, setAccessOpen] = useState(false);
  const navItems = localDesktop ? NAV_ITEMS : NAV_ITEMS.filter((item) => item.path !== '/');
  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-20 border-b bg-card/90 backdrop-blur print:hidden">
        <div className="mx-auto flex max-w-5xl flex-col gap-2 px-3 py-2 sm:h-14 sm:flex-row sm:items-center sm:justify-between sm:px-4 sm:py-0">
          <div className="flex items-center gap-2 font-semibold text-primary">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-primary-foreground text-sm">
              销
            </span>
            <span className="whitespace-nowrap">高定家居销售单</span>
            {localDesktop && !cloudMode && (
              <button
                type="button"
                onClick={() => setAccessOpen(true)}
                title="手机访问设置"
                className="ml-auto flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-primary/30 px-2 py-1 text-xs font-normal text-primary transition-colors hover:bg-primary/10 sm:ml-3"
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">手机访问</span>
              </button>
            )}
          </div>
          <nav className="grid w-full grid-cols-4 gap-1 sm:w-auto sm:flex sm:items-center">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  end={item.end}
                  aria-label={item.label}
                  className={({ isActive }) =>
                    cn(
                      'flex min-w-0 items-center justify-center gap-1 rounded-md px-1 py-2 text-[11px] transition-colors sm:gap-1.5 sm:px-3 sm:text-sm',
                      isActive
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
                    )
                  }
                >
                  <Icon className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
                  <span className="whitespace-nowrap sm:hidden">{item.mobileLabel}</span>
                  <span className="hidden whitespace-nowrap sm:inline">{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-3 py-4 sm:px-4 sm:py-6 print:p-0">
        {!localDesktop && (
          <div className="mb-4 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm text-primary print:hidden">
            只读查看模式 · 手机上可以查看订单和标记发货，改单请在电脑上操作
          </div>
        )}
        <Outlet />
      </main>
      {localDesktop && <AccessSettingsDialog open={accessOpen} onOpenChange={setAccessOpen} />}
    </div>
  );
};
