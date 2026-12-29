import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { toast } from 'sonner';
import { Copy, Globe, KeyRound, RefreshCw, Smartphone, Wifi } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface AccessInfo {
  passwordConfigured: boolean;
  passwordRequired: boolean;
  tunnelUrl: string;
  tunnelRunning?: boolean;
  tunnelStarting?: boolean;
  tunnelEnabled?: boolean;
  tunnelError?: string;
  lanUrls: string[];
}

const copyText = async (text: string, tip: string) => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(tip);
  } catch {
    toast.error('复制失败，请手动选中后复制');
  }
};

const Pill = ({ tone, children }: { tone: 'ok' | 'warn' | 'off' | 'bad'; children: ReactNode }) => {
  const tones = {
    ok: 'bg-emerald-100 text-emerald-700',
    warn: 'bg-amber-100 text-amber-700',
    off: 'bg-muted text-muted-foreground',
    bad: 'bg-rose-100 text-rose-700',
  } as const;
  return <span className={`rounded px-1.5 py-0.5 text-[11px] ${tones[tone]}`}>{children}</span>;
};

const QrPanel = ({ url }: { url: string }) => (
  <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-start">
    <div className="shrink-0 self-center rounded-xl bg-white p-2 ring-1 ring-border">
      <QRCodeSVG value={url} size={132} level="M" />
    </div>
    <div className="min-w-0 flex-1 space-y-2">
      <code className="block break-all rounded bg-background px-2 py-1.5 text-xs text-foreground">{url}</code>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="gap-1"
        onClick={() => copyText(url, '地址已复制，可以发到微信里用手机打开')}
      >
        <Copy className="h-3.5 w-3.5" />
        复制地址
      </Button>
      <p className="text-xs text-muted-foreground">手机相机扫左边二维码，直接就能打开。</p>
    </div>
  </div>
);

export const AccessSettingsDialog = ({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const [info, setInfo] = useState<AccessInfo | null>(null);
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [tunnelBusy, setTunnelBusy] = useState(false);
  const aliveRef = useRef(true);

  const loadInfo = useCallback(async () => {
    try {
      const res = await fetch('/api/access-info', { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as AccessInfo;
      if (aliveRef.current) setInfo(data);
    } catch {
      /* 服务重启期间忽略 */
    }
  }, []);

  useEffect(() => {
    aliveRef.current = open;
    if (!open) return;
    void loadInfo();
    const timer = setInterval(() => {
      void loadInfo();
    }, 4000);
    return () => {
      aliveRef.current = false;
      clearInterval(timer);
    };
  }, [open, loadInfo]);

  const savePassword = async () => {
    if (password.trim().length < 8) {
      toast.error('请设置至少 8 位访问密码');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/password', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: password.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || '保存失败');
        return;
      }
      toast.success('手机访问密码已更新，手机上需要重新登录');
      setPassword('');
      setInfo((prev) => (prev ? { ...prev, passwordConfigured: true } : prev));
    } catch {
      toast.error('保存失败，请确认电脑上的服务正在运行');
    } finally {
      setSaving(false);
    }
  };

  const lanUrl = info?.lanUrls?.[0] || '';
  const tunnelUrl = info?.tunnelUrl || '';
  const tunnelOn = info?.tunnelEnabled !== false;

  const tunnelStatus = (() => {
    if (tunnelUrl && info?.tunnelRunning) return { tone: 'ok' as const, text: '外网通道运行中' };
    if (info?.tunnelStarting) return { tone: 'warn' as const, text: '正在建立通道…' };
    if (!tunnelOn) return { tone: 'off' as const, text: '外网通道已关闭' };
    if (info?.tunnelError) return { tone: 'bad' as const, text: '通道启动失败' };
    return { tone: 'warn' as const, text: '通道未连接' };
  })();

  const callTunnel = async (action: 'start' | 'stop' | 'restart') => {
    setTunnelBusy(true);
    try {
      const res = await fetch('/api/tunnel', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || '操作失败');
        return;
      }
      toast.success(
        action === 'stop'
          ? '外网通道已关闭，手机只能在同一 Wi-Fi 下查看'
          : action === 'restart'
            ? '正在重新建立外网通道，几秒后这里会出现新地址'
            : '正在建立外网通道，几秒后这里会出现地址',
      );
      await loadInfo();
    } catch {
      toast.error('操作失败，请确认电脑上的服务正在运行');
    } finally {
      setTunnelBusy(false);
    }
  };

  const toggleTunnel = async (next: boolean) => {
    setInfo((prev) => (prev ? { ...prev, tunnelEnabled: next } : prev));
    await callTunnel(next ? 'start' : 'stop');
  };

  const togglePassword = async (next: boolean) => {
    setSwitching(true);
    try {
      const res = await fetch('/api/access-mode', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requirePassword: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || '设置失败');
        return;
      }
      setInfo((prev) => (prev ? { ...prev, passwordRequired: next } : prev));
      setPassword('');
      toast.success(next ? '已开启密码，手机打开时需要输入访问密码' : '已取消密码，手机打开地址直接就能看（只读）');
    } catch {
      toast.error('设置失败，请确认电脑上的服务正在运行');
    } finally {
      setSwitching(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Smartphone className="h-5 w-5 text-primary" />
            手机访问设置
          </DialogTitle>
          <DialogDescription>
            手机只能查看订单，不能修改数据；订单以电脑保存的为准，电脑每保存一次自动同步。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="rounded-lg border bg-muted/30 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                <Globe className="h-4 w-4 text-primary" />
                外网地址（手机用流量或别的 Wi-Fi 也能打开）
                <Pill tone={tunnelStatus.tone}>{tunnelStatus.text}</Pill>
              </div>
              <Switch
                checked={tunnelOn}
                disabled={tunnelBusy || !info}
                onCheckedChange={(next) => void toggleTunnel(next)}
              />
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              电脑开机后自动建立通道；手机扫下面二维码或用相机打开地址即可。
            </p>
            {tunnelUrl ? (
              <>
                <QrPanel url={tunnelUrl} />
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="mt-1 gap-1 px-0 text-xs"
                  disabled={tunnelBusy}
                  onClick={() => void callTunnel('restart')}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  通道异常时点这里重新生成地址
                </Button>
              </>
            ) : (
              <p className="mt-2 text-xs text-muted-foreground">
                {tunnelOn
                  ? '正在建立外网通道，一般 5～15 秒后自动出现地址，不用手动操作。'
                  : '外网通道已关闭，把上面的开关打开就能生成地址。'}
              </p>
            )}
            {info?.tunnelError && tunnelOn && (
              <p className="mt-1 text-xs text-rose-600">{info.tunnelError}</p>
            )}
          </div>

          <div className="rounded-lg border bg-muted/30 p-3">
            <div className="flex items-center gap-1.5 text-sm font-medium text-foreground">
              <Wifi className="h-4 w-4 text-primary" />
              局域网地址（手机和电脑连同一个 Wi-Fi 时用）
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              同一个 Wi-Fi 下速度最快，也不依赖外网通道。
            </p>
            {lanUrl ? (
              <QrPanel url={lanUrl} />
            ) : (
              <p className="mt-2 text-xs text-muted-foreground">
                没有检测到局域网地址，请确认电脑已连接 Wi-Fi 或网线。
              </p>
            )}
          </div>

          <div className="rounded-lg border bg-muted/30 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                <KeyRound className="h-4 w-4 text-primary" />
                手机打开时需要密码
                <Pill tone={info?.passwordRequired === false ? 'warn' : 'ok'}>
                  {info?.passwordRequired === false ? '已取消' : '已开启'}
                </Pill>
              </div>
              <Switch
                checked={info?.passwordRequired !== false}
                disabled={switching || !info}
                onCheckedChange={(next) => void togglePassword(next)}
              />
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {info?.passwordRequired === false
                ? '已取消密码：拿到地址的人打开就能查看订单和客户电话。手机端始终只读，不能改数据。'
                : '手机会先要求输入访问密码，只有知道密码的人才能查看订单。'}
            </p>
            {info?.passwordRequired !== false && (
              <div className="mt-2 flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <Label htmlFor="phone-password" className="text-xs text-muted-foreground">
                    新密码（至少 8 位，忘了可直接设一个新的）
                  </Label>
                  <Input
                    id="phone-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="输入新的手机访问密码"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="mt-1"
                  />
                </div>
                <Button
                  type="button"
                  className="shrink-0"
                  disabled={saving || password.trim().length < 8}
                  onClick={savePassword}
                >
                  {saving ? '保存中…' : '保存密码'}
                </Button>
              </div>
            )}
          </div>

          <p className="rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            想在手机上像小程序一样用：用手机浏览器打开上面的地址后，点浏览器菜单里的「添加到主屏幕」，桌面上就会出现一个销售单图标，以后一点就进。
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
};
