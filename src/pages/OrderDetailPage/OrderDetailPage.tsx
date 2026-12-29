import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { toPng } from 'html-to-image';
import { toast } from 'sonner';
import { Printer, ArrowLeft, Pencil, ImageDown, Loader2, Truck, PackageCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import OrderDocument from '@/components/OrderDocument';
import {
  getOrder,
  orderTotal,
  orderCost,
  orderFixedCost,
  orderGrossProfit,
  orderGrossMargin,
  orderUncostedLineCount,
  formatMoney,
  setOrderShipped,
  isShipped,
} from '@/data/salesOrder';
import { isLocalDesktop, requestShipToggle } from '@/data/sharedSnapshot';

export default function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [order, setOrder] = useState(() => (id ? getOrder(id) : undefined));
  const [savingImg, setSavingImg] = useState(false);
  const uncostedLineCount = order ? orderUncostedLineCount(order) : 0;
  const shipped = order ? isShipped(order) : false;

  const handleToggleShipped = async () => {
    if (!order) return;
    const target = !shipped;
    if (!isLocalDesktop()) {
      // 手机端：服务端接口改发货状态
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
    setOrder(next);
    toast.success(next.shipped ? '已标记为已发货' : '已改回未发货');
  };

  const handleSaveImage = async () => {
    const node = document.querySelector('.print-area');
    if (!node) return;
    setSavingImg(true);
    try {
      const dataUrl = await toPng(node as HTMLElement, {
        pixelRatio: 2,
        backgroundColor: '#ffffff',
      });
      const link = document.createElement('a');
      link.download = `销售单_${order?.no || '新单'}.png`;
      link.href = dataUrl;
      link.click();
      toast.success('图片已保存，可发送给客户');
    } catch (err) {
      console.error(err);
      toast.error('生成图片失败，请重试');
    } finally {
      setSavingImg(false);
    }
  };

  if (!order) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-20 text-center">
        <p className="text-muted-foreground">未找到该销售单</p>
        <Link to="/orders">
          <Button variant="outline">
            <ArrowLeft className="h-4 w-4" />
            返回历史订单
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 print:hidden sm:flex-row sm:items-center sm:justify-between">
        <Link to="/orders">
          <Button variant="ghost" size="sm">
            <ArrowLeft className="h-4 w-4" />
            返回
          </Button>
        </Link>
        <div className="flex flex-wrap gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium ${
              shipped
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600'
                : 'border-amber-500/40 bg-amber-500/10 text-amber-600'
            }`}
          >
            {shipped ? <PackageCheck className="h-3.5 w-3.5" /> : <Truck className="h-3.5 w-3.5" />}
            {shipped ? '已发货' : '未发货'}
          </span>
          <Button variant="outline" size="sm" onClick={handleToggleShipped}>
            {shipped ? <Truck className="h-4 w-4" /> : <PackageCheck className="h-4 w-4" />}
            {shipped ? '改回未发货' : '标记已发货'}
          </Button>
          {isLocalDesktop() && (
            <Link to={`/?edit=${order.id}`}>
              <Button variant="outline" size="sm">
                <Pencil className="h-4 w-4" />
                编辑
              </Button>
            </Link>
          )}
          <Button variant="outline" size="sm" onClick={handleSaveImage} disabled={savingImg}>
            {savingImg ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageDown className="h-4 w-4" />}
            保存为图片
          </Button>
          <Button onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            打印
          </Button>
        </div>
      </div>

      <Card className="print:border-0 print:shadow-none">
        <CardContent className="p-4 sm:p-6 print:p-0">
          <OrderDocument order={order} />
        </CardContent>
      </Card>

      <Card className="print:hidden">
        <CardContent className="space-y-3 p-4 sm:p-5">
          <div>
            <h2 className="font-semibold">内部利润核算</h2>
            <p className="text-xs text-muted-foreground">仅供内部查看，不会出现在销售单图片或打印件中。</p>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-md bg-muted/40 p-3">
              <div className="text-xs text-muted-foreground">订单总额</div>
              <div className="mt-1 font-semibold">{formatMoney(orderTotal(order))} 元</div>
            </div>
            <div className="rounded-md bg-muted/40 p-3">
              <div className="text-xs text-muted-foreground">商品入库成本</div>
              <div className="mt-1 font-semibold">{formatMoney(orderCost(order))} 元</div>
            </div>
            <div className="rounded-md bg-muted/40 p-3">
              <div className="text-xs text-muted-foreground">固定成本（打包 30 + 配送 50）</div>
              <div className="mt-1 font-semibold">{formatMoney(orderFixedCost(order))} 元</div>
            </div>
            <div className="col-span-2 rounded-md bg-muted/40 p-3 sm:col-span-1">
              <div className="text-xs text-muted-foreground">预计毛利 · 毛利率 {uncostedLineCount ? '待补成本' : `${orderGrossMargin(order).toFixed(1)}%`}</div>
              <div className={`mt-1 text-lg font-bold ${orderGrossProfit(order) < 0 ? 'text-destructive' : 'text-primary'}`}>
                {formatMoney(orderGrossProfit(order))} 元
              </div>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            毛利按订单总额减商品入库成本和每单固定打包费 30 元、配送费 50 元估算；{uncostedLineCount ? `还有 ${uncostedLineCount} 项商品未录入成本，当前毛利仅供参考。` : '商品成本已维护。'} 暂未计人工、税费等其他支出。
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
