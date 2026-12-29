import { FormEvent, ReactNode, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  applySharedSnapshot,
  getLocalSnapshot,
  isLocalDesktop,
  mergeSharedSnapshot,
  queueSharedSnapshotSync,
  setAccessMode,
  setSyncErrorHandler,
  SharedSnapshot,
} from '@/data/sharedSnapshot';

interface AccessGateProps {
  children: ReactNode;
}

interface AccessStatus {
  configured: boolean;
  authenticated: boolean;
  canSetup: boolean;
  writeAllowed?: boolean;
  cloudMode?: boolean;
}

async function fetchStatus(): Promise<AccessStatus | null> {
  try {
    const response = await fetch('/api/status', { credentials: 'same-origin', cache: 'no-store' });
    if (!response.ok) return null;
    return (await response.json()) as AccessStatus;
  } catch {
    return null;
  }
}

async function loadSharedSnapshot(): Promise<void> {
  const response = await fetch('/api/snapshot', { credentials: 'same-origin', cache: 'no-store' });
  if (!response.ok) throw new Error('读取共享订单失败，请重新登录');
  const remote = (await response.json()) as SharedSnapshot;
  if (isLocalDesktop()) {
    // 电脑本机数据优先：只合并服务端多出来的记录，然后把合并结果回传，避免刚保存的订单被旧快照覆盖
    mergeSharedSnapshot(remote);
    queueSharedSnapshotSync();
  } else {
    applySharedSnapshot(remote);
  }
}

export default function AccessGate({ children }: AccessGateProps) {
  const [status, setStatus] = useState<AccessStatus | null>(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setSyncErrorHandler((message) => toast.error(message, { duration: 8000 }));
    const checkAccess = async () => {
      try {
        const nextStatus = await fetchStatus();
        if (!nextStatus) throw new Error('共享服务未启动');
        setAccessMode({ writeAllowed: nextStatus.writeAllowed, cloudMode: nextStatus.cloudMode });
        if (nextStatus.authenticated) await loadSharedSnapshot();
        if (active) {
          setStatus(nextStatus);
          setAuthenticated(nextStatus.authenticated);
        }
      } catch {
        if (active) setError('共享访问服务尚未启动，请在电脑上运行销售单启动程序。');
      }
    };
    void checkAccess();
    return () => {
      active = false;
      setSyncErrorHandler(null);
    };
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    if (!status) return;
    if (status.canSetup && password !== confirmPassword) {
      setError('两次输入的密码不一致');
      return;
    }
    if (password.length < 12) {
      setError('访问密码至少需要 12 位');
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(status.canSetup ? '/api/setup' : '/api/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(status.canSetup
          ? { password, snapshot: getLocalSnapshot() }
          : { password }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || '登录失败');
      // 登录后重新取一次权限：云端要凭会话才能写数据
      const nextStatus = await fetchStatus();
      if (nextStatus) {
        setAccessMode({ writeAllowed: nextStatus.writeAllowed, cloudMode: nextStatus.cloudMode });
        setStatus(nextStatus);
      }
      await loadSharedSnapshot();
      setAuthenticated(true);
      setPassword('');
      setConfirmPassword('');
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : '操作失败，请重试');
    } finally {
      setBusy(false);
    }
  };

  if (authenticated) return <>{children}</>;

  // 电脑本机免密：状态还没回来时只显示加载中，不再闪一下登录框
  if (!status && !error) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-muted/30 px-4 py-8">
        <p className="text-sm text-muted-foreground">正在加载销售单…</p>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/30 px-4 py-8">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{status?.canSetup ? '设置订单访问密码' : '登录销售单'}</CardTitle>
          <p className="text-sm text-muted-foreground">
            {status?.canSetup
              ? '请创建一个至少 12 位的密码。手机访问时也需要使用这个密码。'
              : '订单数据已启用访问保护，请输入访问密码。'}
          </p>
        </CardHeader>
        <CardContent>
          {status?.canSetup === false && !status.configured && (
            <p className="mb-4 rounded-md bg-muted p-3 text-sm text-muted-foreground">
              先在电脑本机打开销售单并完成首次设置，然后手机才能登录查看。
            </p>
          )}
          {error && <p className="mb-4 text-sm text-destructive">{error}</p>}
          {status && (status.canSetup || status.configured) && (
            <form className="space-y-4" onSubmit={submit}>
              <div className="space-y-1.5">
                <Label htmlFor="access-password">{status.canSetup ? '新访问密码' : '访问密码'}</Label>
                <Input
                  id="access-password"
                  type="password"
                  autoComplete={status.canSetup ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  minLength={12}
                  required
                />
              </div>
              {status.canSetup && (
                <div className="space-y-1.5">
                  <Label htmlFor="confirm-password">确认访问密码</Label>
                  <Input
                    id="confirm-password"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    minLength={12}
                    required
                  />
                </div>
              )}
              <Button className="w-full" type="submit" disabled={busy}>
                {busy ? '请稍候…' : status.canSetup ? '设置密码并保存本机订单' : '登录查看订单'}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
