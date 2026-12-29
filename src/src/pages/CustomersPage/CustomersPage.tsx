import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Users, UserPlus, Phone, MapPin, Pencil, Trash2, ReceiptText, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { isLocalDesktop } from '@/data/sharedSnapshot';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  ICustomer,
  loadCustomers,
  saveCustomer,
  updateCustomer,
  deleteCustomer,
  customerOrderStats,
  formatMoney,
} from '@/data/salesOrder';

interface CustomerFormState {
  name: string;
  phone: string;
  address: string;
  note: string;
}

const emptyForm: CustomerFormState = { name: '', phone: '', address: '', note: '' };

export default function CustomersPage() {
  const navigate = useNavigate();
  const [customers, setCustomers] = useState<ICustomer[]>(() => loadCustomers());
  const [keyword, setKeyword] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<CustomerFormState>(emptyForm);

  const refresh = () => setCustomers(loadCustomers());

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    const list = kw
      ? customers.filter(
          (c) =>
            c.name.toLowerCase().includes(kw) ||
            c.phone.toLowerCase().includes(kw) ||
            c.address.toLowerCase().includes(kw)
        )
      : customers;
    return [...list].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [customers, keyword]);

  const openAdd = () => {
    setEditingId(null);
    setForm(emptyForm);
    setDialogOpen(true);
  };

  const openEdit = (c: ICustomer) => {
    setEditingId(c.id);
    setForm({ name: c.name, phone: c.phone, address: c.address, note: c.note || '' });
    setDialogOpen(true);
  };

  const handleSubmit = () => {
    if (!form.name.trim()) {
      toast.error('请填写客户名称');
      return;
    }
    if (editingId) {
      const target = customers.find((c) => c.id === editingId);
      if (target) {
        updateCustomer({ ...target, ...form, name: form.name.trim() });
        toast.success('客户已更新');
      }
    } else {
      saveCustomer({ ...form, name: form.name.trim() });
      toast.success('客户已添加');
    }
    setDialogOpen(false);
    refresh();
  };

  const handleDelete = (c: ICustomer) => {
    if (window.confirm(`确定删除客户「${c.name}」的档案吗？\n（不影响已保存的销售单）`)) {
      deleteCustomer(c.id);
      toast.success('客户已删除');
      refresh();
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="flex items-center gap-2 text-xl font-semibold">
          <Button variant="ghost" size="icon" title="返回上一页" onClick={() => navigate(-1)}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <Users className="h-5 w-5" />
          客户档案
        </h1>
        {isLocalDesktop() && (
          <Button onClick={openAdd}>
            <UserPlus className="h-4 w-4" />
            添加客户
          </Button>
        )}
      </div>

      <div className="max-w-sm">
        <Input
          value={keyword}
          placeholder="按客户名称 / 电话 / 地址搜索"
          onChange={(e) => setKeyword(e.target.value)}
        />
      </div>

      {filtered.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-2 py-14 text-center text-muted-foreground">
            <Users className="h-10 w-10" />
            <p>{customers.length === 0 ? '暂无客户档案，保存销售单会自动归档客户' : '没有匹配的客户'}</p>
            {isLocalDesktop() && (
              <Button variant="outline" size="sm" onClick={openAdd}>
                <UserPlus className="h-4 w-4" />
                添加第一个客户
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {filtered.map((c) => {
            const stats = customerOrderStats(c.name);
            return (
              <Card key={c.id}>
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-start justify-between gap-2 text-base">
                    <span className="font-semibold">{c.name}</span>
                    {isLocalDesktop() && (
                      <div className="flex shrink-0 items-center gap-1">
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(c)} aria-label="编辑">
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive hover:text-destructive"
                          onClick={() => handleDelete(c)}
                          aria-label="删除"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-1 text-sm">
                  <div className="flex items-center gap-1.5 text-muted-foreground">
                    <Phone className="h-3.5 w-3.5" />
                    <span>{c.phone || '—'}</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-muted-foreground">
                    <MapPin className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{c.address || '—'}</span>
                  </div>
                  {c.note && (
                    <div className="pt-1 text-xs text-muted-foreground">备注：{c.note}</div>
                  )}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-2 text-xs">
                    <span className="flex items-center gap-1 text-muted-foreground">
                      <ReceiptText className="h-3.5 w-3.5" />
                      {stats.count} 单
                    </span>
                    <span className="text-muted-foreground">
                      累计 <span className="font-medium text-primary">{formatMoney(stats.total)}</span> 元
                    </span>
                    <span className="text-muted-foreground">
                      预计毛利 <span className={`font-medium ${stats.grossProfit < 0 ? 'text-destructive' : 'text-primary'}`}>{formatMoney(stats.grossProfit)}</span> 元
                      {stats.uncostedLineCount > 0 && <span className="ml-1">（{stats.uncostedLineCount}项待补成本）</span>}
                    </span>
                    <span className="text-muted-foreground">
                      未收 <span className="font-medium text-destructive">{formatMoney(stats.unpaid)}</span> 元
                    </span>
                  </div>
                  {stats.lastDate && (
                    <div className="text-xs text-muted-foreground">最近下单：{stats.lastDate}</div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingId ? '编辑客户' : '添加客户'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label>客户名称 *</Label>
              <Input
                value={form.name}
                placeholder="如：枣庄固诺"
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>联系电话</Label>
              <Input
                value={form.phone}
                placeholder="手机号"
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>联系地址</Label>
              <Input
                value={form.address}
                placeholder="客户联系地址"
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>备注</Label>
              <Textarea
                value={form.note}
                placeholder="其他备注信息"
                rows={3}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              取消
            </Button>
            <Button onClick={handleSubmit}>保存</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
