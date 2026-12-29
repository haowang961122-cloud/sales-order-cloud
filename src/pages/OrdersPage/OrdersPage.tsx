import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { ReceiptText, Trash2, Plus, FileStack, Wallet, HandCoins, ArrowLeft, Truck, PackageCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { isLocalDesktop, requestShipToggle } from '@/data/sharedSnapshot';
import {
  loadOrders,
  deleteOrder,
  getOrder,
  orderTotal,
  orderGrossProfit,
  orderUncostedLineCount,
  unpaidAmount,
  formatMoney,
  setOrderShipped,
  isShipped,
  ISalesOrder,
} from '@/data/salesOrder';

type ShipFilter = 'all' | 'unshipped' | 'shipped';

function ShipBadge({ shipped }: { shipped: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
        shipped
          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600'
          : 'border-amber-500/40 bg-amber-500/10 text-amber-600'
      }`}
    >
      {shipped ? <PackageCheck className="h-3 w-3" /> : <Truck className="h-3 w-3" />}
      {shipped ? '已发货' : '未发货'}
    </span>
  );
}

export default function OrdersPage() {
  const navigate = useNavigate();
  const [orders, setOrders] = useState<ISalesOrder[]>(() => loadOrders());
  const [keyword, setKeyword] = useState('');
  const [shipFilter, setShipFilter] = useState<ShipFilter>('all');

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    const searched = kw
      ? orders.filter(
          (o) =>
            o.customerName.toLowerCase().includes(kw) ||
            o.no.toLowerCase().includes(kw) ||
            o.phone.toLowerCase().includes(kw) ||
            o.lines.some((line) =>
              [line.name, line.code, line.color, line.spec].some((value) =>
                value?.toLowerCase().includes(kw)
              )
            )
        )
      : orders;
    const list = shipFilter === 'all'
      ? searched
      : searched.filter((o) => (shipFilter === 'shipped' ? isShipped(o) : !isShipped(o)));
    // 按日期倒序（最新的在前），同日期按创建时间倒序
    return [...list].sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
  }, [orders, keyword, shipFilter]);

  const stats = useMemo(() => {
    const count = filtered.length;
    const total = filtered.reduce((s, o) => s + orderTotal(o), 0);
    const grossProfit = filtered.reduce((s, o) => s + orderGrossProfit(o), 0);
    const uncostedLineCount = filtered.reduce((s, o) => s + orderUncostedLineCount(o), 0);
    const deposit = filtered.reduce((s, o) => s + (o.deposit || 0), 0);
    const unpaid = filtered.reduce((s, o) => s + unpaidAmount(o), 0);
    const notShipped = orders.filter((o) => !isShipped(o)).length;
    const shipped = orders.filter((o) => isShipped(o)).length;
    return { count, total, grossProfit, uncostedLineCount, deposit, unpaid, notShipped, shipped, all: orders.length };
  }, [filtered, orders]);

  const handleDelete = (id: string) => {
    const order = getOrder(id);
    if (!order) return;
    if (window.confirm(`确定删除客户「${order.customerName}」的销售单 ${order.no} 吗？`)) {
      deleteOrder(id);
      setOrders(loadOrders());
      toast.success('销售单已删除');
    }
  };

  const handleToggleShipped = async (order: ISalesOrder) => {
    const target = !isShipped(order);
    if (!isLocalDesktop()) {
      // 手机端：走服务端接口，只改这张单的发货状态
      const ok = await requestShipToggle(order.id, target);
      if (!ok) {
        toast.error('标记失败，请检查网络后重试');
        return;
      }
    }
    const next = setOrderShipped(order.id, target);
    if (!next) {
      toast.error('单据不存在或已删除');
      return;
    }
    setOrders(loadOrders());
    toast.success(next.shipped ? `${order.no} 已标记为已发货` : `${order.no} 已改回未发货`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" title="返回上一页" onClick={() => navigate(-1)}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h1 className="text-xl font-semibold">历史订单</h1>
        </div>
        {isLocalDesktop() && (
          <Link to="/">
            <Button>
              <Plus className="h-4 w-4" />
              新建销售单
            </Button>
          </Link>
        )}
      </div>

      <p className="text-xs text-muted-foreground">保存后的订单会记录在这里。查看或编辑都不会删除记录，只有手动删除并确认后才会移除。</p>

      {/* 汇总统计 */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm text-muted-foreground">汇总（当前列表）</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <div className="flex items-center gap-2">
            <FileStack className="h-5 w-5 text-muted-foreground" />
            <div>
              <div className="text-lg font-bold">{stats.count}</div>
              <div className="text-xs text-muted-foreground">单据数</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Truck className="h-5 w-5 text-amber-500" />
            <div>
              <div className="text-lg font-bold text-amber-600">{stats.notShipped}</div>
              <div className="text-xs text-muted-foreground">未发货(单)</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <PackageCheck className="h-5 w-5 text-emerald-500" />
            <div>
              <div className="text-lg font-bold text-emerald-600">{stats.shipped}</div>
              <div className="text-xs text-muted-foreground">已发货(单)</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Wallet className="h-5 w-5 text-muted-foreground" />
            <div>
              <div className="text-lg font-bold text-primary">{formatMoney(stats.total)}</div>
              <div className="text-xs text-muted-foreground">累计金额(元)</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Wallet className="h-5 w-5 text-muted-foreground" />
            <div>
              <div className={`text-lg font-bold ${stats.grossProfit < 0 ? 'text-destructive' : 'text-primary'}`}>{formatMoney(stats.grossProfit)}</div>
              <div className="text-xs text-muted-foreground">预计毛利(元)</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <HandCoins className="h-5 w-5 text-muted-foreground" />
            <div>
              <div className="text-lg font-bold text-destructive">{formatMoney(stats.unpaid)}</div>
              <div className="text-xs text-muted-foreground">未收金额(元)</div>
            </div>
          </div>
          <p className="col-span-2 text-xs text-muted-foreground sm:col-span-3 lg:col-span-6">
            未发货 / 已发货按当前全部单据统计；金额、毛利按当前列表统计。{stats.uncostedLineCount ? `当前有 ${stats.uncostedLineCount} 项商品未录成本，暂按 0 元计算。` : '商品成本已维护。'}
          </p>
        </CardContent>
      </Card>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
        <div className="w-full max-w-sm">
          <Input
            value={keyword}
            placeholder="按客户、单号、电话或商品搜索"
            onChange={(e) => setKeyword(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {([
            { key: 'all', label: `全部 ${stats.all}` },
            { key: 'unshipped', label: `未发货 ${stats.notShipped}` },
            { key: 'shipped', label: `已发货 ${stats.shipped}` },
          ] as { key: ShipFilter; label: string }[]).map((item) => (
            <Button
              key={item.key}
              type="button"
              size="sm"
              variant={shipFilter === item.key ? 'default' : 'outline'}
              onClick={() => setShipFilter(item.key)}
            >
              {item.label}
            </Button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-2 py-14 text-center text-muted-foreground">
            <ReceiptText className="h-10 w-10" />
            <p>{shipFilter === 'all' ? '暂无历史订单' : shipFilter === 'unshipped' ? '没有未发货的单据' : '没有已发货的单据'}</p>
            <Link to="/" className="text-sm text-primary hover:underline">
              去新建一张销售单
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((order) => (
            <Card key={order.id}>
              <CardContent className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:p-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-semibold">{order.customerName || '未命名客户'}</span>
                    <span className="text-xs text-muted-foreground">{order.no}</span>
                    <ShipBadge shipped={isShipped(order)} />
                  </div>
                  <div className="mt-1 text-sm text-muted-foreground">
                    {order.date}
                    {order.phone ? ` · ${order.phone}` : ''}
                    <span className="ml-3">共 {order.lines.length} 项</span>
                  </div>
                  <div className="mt-1 flex items-center gap-4 text-xs">
                    <span className="text-muted-foreground">
                      已付订金 <span className="font-medium text-info">{formatMoney(order.deposit || 0)}</span>
                    </span>
                    <span className="text-muted-foreground">
                      未付 <span className="font-medium text-destructive">{formatMoney(unpaidAmount(order))}</span>
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    预计毛利 <span className={`font-medium ${orderGrossProfit(order) < 0 ? 'text-destructive' : 'text-primary'}`}>{formatMoney(orderGrossProfit(order))}</span> 元
                    {orderUncostedLineCount(order) > 0 && <span className="ml-1">· {orderUncostedLineCount(order)} 项待补成本</span>}
                  </div>
                </div>
                <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:shrink-0 sm:justify-end sm:gap-3">
                  <span className="mr-auto text-base font-bold text-primary sm:mr-0">{formatMoney(orderTotal(order))} 元</span>
                  <Button asChild variant="outline" size="sm">
                    <Link to={`/orders/${order.id}`}>查看详情</Link>
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className={isShipped(order) ? 'border-emerald-500/50 text-emerald-600 hover:bg-emerald-500/10' : 'border-amber-500/50 text-amber-600 hover:bg-amber-500/10'}
                    onClick={() => handleToggleShipped(order)}
                    title={isShipped(order) ? '改回未发货' : '标记为已发货'}
                  >
                    {isShipped(order) ? <PackageCheck className="h-4 w-4" /> : <Truck className="h-4 w-4" />}
                    {isShipped(order) ? '已发货' : '标记发货'}
                  </Button>
                  {isLocalDesktop() && (
                    <>
                      <Button asChild variant="outline" size="sm">
                        <Link to={`/?edit=${order.id}`}>编辑</Link>
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="border-destructive text-destructive hover:bg-destructive hover:text-destructive-foreground"
                        onClick={() => handleDelete(order.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                        删除
                      </Button>
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
