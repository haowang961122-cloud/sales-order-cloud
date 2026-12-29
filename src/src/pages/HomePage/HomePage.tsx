import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Plus, Trash2, Save, Printer, Search, ArrowLeft, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import OrderDocument from '@/components/OrderDocument';
import CustomerCombobox from '@/components/CustomerCombobox';
import { loadProducts } from '@/data/products';
import {
  ISalesOrder,
  createEmptyLine,
  makeOrderNumber,
  saveOrder,
  updateOrder,
  getOrder,
  upsertCustomerFromOrder,
  lineAmount,
  lineUnitCost,
  lineUnitCostKnown,
  orderUncostedLineCount,
  orderTotal,
  orderCost,
  orderFixedCost,
  orderGrossProfit,
  orderGrossMargin,
  unpaidAmount,
  formatMoney,
  moneyToChinese,
  todayStr,
  getFooterNote,
  setFooterNote,
} from '@/data/salesOrder';

interface DraftLine {
  id: string;
  code: string;
  name: string;
  color: string;
  spec: string;
  unit: string;
  qty: number;
  price: number;
  unitCost?: number;
  unitCostKnown?: boolean;
  remark: string;
}

interface DraftOrder {
  customerName: string;
  phone: string;
  date: string;
  address: string;
  lines: DraftLine[];
  packingFee: number;
  deliveryFee: number;
  deposit: number;
  note: string;
}

function emptyDraft(): DraftOrder {
  return {
    customerName: '',
    phone: '',
    date: todayStr(),
    address: '',
    lines: [createEmptyLine()],
    packingFee: 0,
    deliveryFee: 0,
    deposit: 0,
    note: '提货时需付清尾款',
  };
}

function nonNegativeNumber(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
}

export default function HomePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const editId = searchParams.get('edit');
  const [editingId, setEditingId] = useState<string | null>(editId);
  const [draft, setDraft] = useState<DraftOrder>(() => {
    if (editId) {
      const o = getOrder(editId);
      if (o) {
        return {
          customerName: o.customerName,
          phone: o.phone,
          date: o.date,
          address: o.address,
          lines: o.lines.map((l) => ({ ...l, unitCost: lineUnitCost(l), unitCostKnown: lineUnitCostKnown(l) })),
          packingFee: o.packingFee || 0,
          deliveryFee: o.deliveryFee || 0,
          deposit: o.deposit || 0,
          note: o.note || '',
        };
      }
    }
    return emptyDraft();
  });
  const [printOrder, setPrintOrder] = useState<ISalesOrder | null>(null);
  const [printWhenReady, setPrintWhenReady] = useState(false);
  const [pickerLineId, setPickerLineId] = useState<string | null>(null);
  const [pickerKeyword, setPickerKeyword] = useState('');
  const [footerNote, setFooterNoteState] = useState<string>(() => getFooterNote());
  const products = useMemo(() => loadProducts(), []);
  const filteredProducts = useMemo(() => {
    const kw = pickerKeyword.trim().toLowerCase();
    if (!kw) return products;
    return products.filter((p) =>
      [p.name, p.code, p.color, p.spec, p.unit].some((f) => f && f.toLowerCase().includes(kw))
    );
  }, [products, pickerKeyword]);

  const update = (patch: Partial<DraftOrder>) => setDraft((d) => ({ ...d, ...patch }));

  const updateLine = (id: string, patch: Partial<DraftLine>) =>
    setDraft((d) => ({
      ...d,
      lines: d.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    }));

  const addLine = () => setDraft((d) => ({ ...d, lines: [...d.lines, createEmptyLine()] }));

  const removeLine = (id: string) => {
    if (pickerLineId === id) {
      setPickerLineId(null);
      setPickerKeyword('');
    }
    setDraft((d) => ({
      ...d,
      lines: d.lines.length > 1 ? d.lines.filter((l) => l.id !== id) : d.lines,
    }));
  };

  const total = orderTotal(draft as unknown as ISalesOrder);
  const unpaid = unpaidAmount(draft as unknown as ISalesOrder);
  const productCost = orderCost(draft as unknown as ISalesOrder);
  const fixedOrderCost = orderFixedCost(draft as unknown as ISalesOrder);
  const grossProfit = orderGrossProfit(draft as unknown as ISalesOrder);
  const grossMargin = orderGrossMargin(draft as unknown as ISalesOrder);
  const uncostedLineCount = orderUncostedLineCount(draft as unknown as ISalesOrder);

  useEffect(() => {
    if (!printOrder || !printWhenReady) return;
    const frame = window.requestAnimationFrame(() => {
      window.print();
      setPrintWhenReady(false);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [printOrder, printWhenReady]);

  const handleSave = () => {
    if (!draft.customerName.trim()) {
      toast.error('请填写客户名称');
      return;
    }
    const validLines = draft.lines.filter((l) => l.name.trim() !== '');
    if (validLines.length === 0) {
      toast.error('请至少填写一条产品明细');
      return;
    }
    const invalidQuantityIndex = draft.lines.findIndex(
      (line) => line.name.trim() && (!Number.isFinite(line.qty) || line.qty <= 0)
    );
    if (invalidQuantityIndex >= 0) {
      toast.error(`第 ${invalidQuantityIndex + 1} 项产品的数量需要大于 0`);
      return;
    }

    // 保存底部备注条款为全局默认
    setFooterNote(footerNote);

    if (editingId) {
      const existing = getOrder(editingId);
      if (!existing) {
        toast.error('原单据不存在或已删除');
        return;
      }
      const updated: ISalesOrder = {
        ...existing,
        customerName: draft.customerName.trim(),
        phone: draft.phone.trim(),
        date: draft.date,
        address: draft.address.trim(),
        lines: validLines.map((l) => ({ ...l, id: l.id, unitCost: lineUnitCost(l), unitCostKnown: lineUnitCostKnown(l) })),
        packingFee: draft.packingFee || 0,
        deliveryFee: draft.deliveryFee || 0,
        deposit: draft.deposit || 0,
        note: draft.note.trim(),
      };
      updateOrder(updated);
      upsertCustomerFromOrder(updated);
      toast.success('销售单已更新，历史订单已更新');
      navigate('/orders');
      return;
    }

    const order: ISalesOrder = {
      id: `o-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      no: makeOrderNumber(draft.date),
      customerName: draft.customerName.trim(),
      phone: draft.phone.trim(),
      date: draft.date,
      address: draft.address.trim(),
      lines: validLines.map((l) => ({ ...l, id: l.id, unitCost: lineUnitCost(l), unitCostKnown: lineUnitCostKnown(l) })),
      packingFee: draft.packingFee || 0,
      deliveryFee: draft.deliveryFee || 0,
      deposit: draft.deposit || 0,
      note: draft.note.trim(),
      createdAt: new Date().toISOString(),
    };
    saveOrder(order);
    upsertCustomerFromOrder(order);
    toast.success('销售单已保存，已加入历史订单');
    navigate('/orders');
  };

  const handlePrint = () => {
    const editingNo = editingId ? getOrder(editingId)?.no : undefined;
    const orderForPrint: ISalesOrder = {
      id: 'print-temp',
      no: editingNo || makeOrderNumber(draft.date),
      customerName: draft.customerName.trim(),
      phone: draft.phone.trim(),
      date: draft.date,
      address: draft.address.trim(),
      lines: draft.lines.filter((l) => l.name.trim() !== '').map((l) => ({ ...l, unitCost: lineUnitCost(l), unitCostKnown: lineUnitCostKnown(l) })),
      packingFee: draft.packingFee || 0,
      deliveryFee: draft.deliveryFee || 0,
      deposit: draft.deposit || 0,
      note: draft.note.trim(),
      createdAt: new Date().toISOString(),
    };
    // 等临时单据完成渲染后再打开打印窗口，避免打印到空白内容。
    setPrintOrder(orderForPrint);
    setPrintWhenReady(true);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 print:hidden sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" type="button" title="返回上一页" onClick={() => navigate(-1)}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h1 className="text-xl font-semibold">{editingId ? '编辑销售单' : '新建销售单'}</h1>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <Button className="flex-1 sm:flex-none" variant="outline" onClick={handlePrint} type="button">
            <Printer className="h-4 w-4" />
            打印预览
          </Button>
          <Button className="flex-1 sm:flex-none" onClick={handleSave}>
            <Save className="h-4 w-4" />
            {editingId ? '保存修改' : '保存销售单'}
          </Button>
        </div>
      </div>

      {editingId && (
        <div className="flex flex-col gap-2 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 text-sm print:hidden sm:flex-row sm:items-center sm:justify-between sm:px-4">
          <span>
            正在编辑历史单据：<span className="font-semibold text-primary">{getOrder(editingId)?.no || ''}</span>
            （保存后将覆盖原单）
          </span>
          <Button
            variant="ghost"
            size="sm"
            type="button"
            onClick={() => {
              setEditingId(null);
              setDraft(emptyDraft());
              navigate('/');
            }}
          >
            取消编辑
          </Button>
        </div>
      )}

      {/* 客户信息 */}
      <Card className="print:hidden">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">客户信息</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="cust-name">客户名称</Label>
            <CustomerCombobox
              value={draft.customerName}
              placeholder="输入或选择老客户"
              onChange={(n) => update({ customerName: n })}
              onSelect={(c) =>
                update({ customerName: c.name, phone: c.phone, address: c.address })
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cust-phone">联系电话</Label>
            <Input
              id="cust-phone"
              value={draft.phone}
              placeholder="客户联系电话"
              onChange={(e) => update({ phone: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cust-date">日期</Label>
            <Input
              id="cust-date"
              type="date"
              value={draft.date}
              onChange={(e) => update({ date: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cust-note">说明</Label>
            <Input
              id="cust-note"
              value={draft.note}
              placeholder="付款说明"
              onChange={(e) => update({ note: e.target.value })}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2 lg:col-span-4">
            <Label htmlFor="cust-address">客户联系地址</Label>
            <Textarea
              id="cust-address"
              value={draft.address}
              placeholder="客户收货 / 联系地址"
              rows={2}
              onChange={(e) => update({ address: e.target.value })}
            />
          </div>
        </CardContent>
      </Card>

      {/* 产品明细 */}
      <Card className="print:hidden">
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <span className="h-4 w-1 rounded bg-primary" />
            产品明细
          </CardTitle>
          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-muted-foreground md:inline">
              可手动填写，也可按名称从库存商品选择
            </span>
            <Button variant="outline" size="sm" type="button" onClick={addLine}>
              <Plus className="h-4 w-4" />
              添加产品
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {draft.lines.map((line, idx) => (
            <div key={line.id} className="rounded-lg border bg-card p-3 sm:p-4">
              <div className="flex items-center justify-between gap-3 border-b pb-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="shrink-0 text-sm font-semibold">产品 {idx + 1}</span>
                  {line.name && <span className="truncate text-sm text-muted-foreground">{line.name}</span>}
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
                  type="button"
                  aria-label={`删除第 ${idx + 1} 项产品`}
                  title="删除产品"
                  onClick={() => removeLine(line.id)}
                  disabled={draft.lines.length <= 1}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>

            <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-[minmax(11rem,2fr)_minmax(5.5rem,1fr)_minmax(4.5rem,.8fr)_minmax(6rem,1.1fr)_minmax(4rem,.65fr)_minmax(4rem,.75fr)_minmax(4.75rem,.85fr)_minmax(5rem,.9fr)_minmax(8rem,1.5fr)]">
                <div className="space-y-1.5">
                  <Label htmlFor={`line-name-${line.id}`}>名称</Label>
                  <div className="flex gap-1">
                    <Input
                      id={`line-name-${line.id}`}
                      className="min-w-0"
                      value={line.name}
                      placeholder="输入商品名称"
                      onChange={(e) => updateLine(line.id, { name: e.target.value })}
                    />
                    <Button
                      variant={pickerLineId === line.id ? 'secondary' : 'outline'}
                      size="icon"
                      className="h-9 w-9 shrink-0"
                      type="button"
                      aria-label={`从库存选择第 ${idx + 1} 项产品`}
                      title="从库存选择"
                      onClick={() => {
                        if (pickerLineId === line.id) {
                          setPickerLineId(null);
                          setPickerKeyword('');
                        } else {
                          setPickerLineId(line.id);
                          setPickerKeyword('');
                        }
                      }}
                    >
                      <Search className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`line-code-${line.id}`}>产品编号</Label>
                  <Input
                    id={`line-code-${line.id}`}
                    value={line.code}
                    placeholder="编号"
                    onChange={(e) => updateLine(line.id, { code: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`line-color-${line.id}`}>颜色</Label>
                  <Input
                    id={`line-color-${line.id}`}
                    value={line.color}
                    placeholder="颜色"
                    onChange={(e) => updateLine(line.id, { color: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`line-spec-${line.id}`}>规格型号</Label>
                  <Input
                    id={`line-spec-${line.id}`}
                    value={line.spec}
                    placeholder="规格型号"
                    onChange={(e) => updateLine(line.id, { spec: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`line-unit-${line.id}`}>单位</Label>
                  <Input
                    id={`line-unit-${line.id}`}
                    value={line.unit}
                    placeholder="单位"
                    onChange={(e) => updateLine(line.id, { unit: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`line-qty-${line.id}`}>数量</Label>
                  <Input
                    id={`line-qty-${line.id}`}
                    type="number"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    value={line.qty === 0 ? '' : line.qty}
                    placeholder="0"
                    onChange={(e) => updateLine(line.id, { qty: nonNegativeNumber(e.target.value) })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`line-price-${line.id}`}>单价（元）</Label>
                  <Input
                    id={`line-price-${line.id}`}
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={line.price === 0 ? '' : line.price}
                    placeholder="0.00"
                    onChange={(e) => updateLine(line.id, { price: nonNegativeNumber(e.target.value) })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>金额（元）</Label>
                  <div className="flex h-9 items-center justify-end rounded-md border bg-muted/40 px-3 font-semibold text-primary">
                    {formatMoney(lineAmount(line))}
                  </div>
                </div>
                <div className="col-span-2 space-y-1.5 lg:col-span-1">
                  <Label htmlFor={`line-remark-${line.id}`}>备注</Label>
                  <Input
                    id={`line-remark-${line.id}`}
                    value={line.remark}
                    placeholder="产品备注"
                    onChange={(e) => updateLine(line.id, { remark: e.target.value })}
                  />
                </div>
              </div>

              {pickerLineId === line.id && (
                <div className="mt-3 rounded-md border bg-popover">
                  <div className="flex items-center gap-2 border-b p-1.5">
                    <div className="relative min-w-0 flex-1">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        autoFocus
                        value={pickerKeyword}
                        aria-label="搜索库存商品"
                        placeholder="搜索名称 / 编号 / 颜色 / 规格"
                        onChange={(e) => setPickerKeyword(e.target.value)}
                        className="h-8 pl-8"
                      />
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 shrink-0"
                      type="button"
                      aria-label="关闭库存商品选择"
                      onClick={() => {
                        setPickerLineId(null);
                        setPickerKeyword('');
                      }}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                  <div className="max-h-48 space-y-1 overflow-auto p-1.5">
                    {filteredProducts.length === 0 ? (
                      <p className="py-4 text-center text-sm text-muted-foreground">没有匹配的库存商品</p>
                    ) : (
                      filteredProducts.map((product) => (
                        <button
                          key={product.id}
                          type="button"
                          onClick={() => {
                            updateLine(line.id, {
                              name: product.name,
                              code: product.code || '',
                              color: product.color || '',
                              spec: product.spec || '',
                              unit: product.unit || '',
                              price: product.price,
                              unitCost: product.unitCost ?? 0,
                              unitCostKnown: product.unitCostKnown === true,
                            });
                            setPickerLineId(null);
                            setPickerKeyword('');
                          }}
                          className="flex w-full flex-col gap-0.5 rounded-sm px-2 py-2 text-left hover:bg-accent focus-visible:bg-accent"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-x-3">
                            <span className="font-medium">{product.name}</span>
                            <span className="text-sm font-semibold text-primary">
                              {formatMoney(product.price)} 元/{product.unit || '个'}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                            {product.code && <span>编号：{product.code}</span>}
                            {product.color && <span>颜色：{product.color}</span>}
                            {product.spec && <span>规格：{product.spec}</span>}
                            {product.unit && <span>单位：{product.unit}</span>}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          ))}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2">
            <span className="text-sm text-muted-foreground">
              产品合计 · {draft.lines.filter((line) => line.name.trim()).length} 项
            </span>
            <span className="text-lg font-bold text-primary">
              {formatMoney(draft.lines.reduce((sum, line) => sum + lineAmount(line), 0))} 元
            </span>
          </div>
        </CardContent>
      </Card>

      {/* 费用与合计 */}
      <Card className="print:hidden">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">费用与合计</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="packing-fee">打包费</Label>
            <Input
              id="packing-fee"
              type="number"
              min="0"
              step="0.01"
              value={draft.packingFee === 0 ? '' : draft.packingFee}
              placeholder="0.00"
              onChange={(e) => update({ packingFee: nonNegativeNumber(e.target.value) })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="delivery-fee">配送费</Label>
            <Input
              id="delivery-fee"
              type="number"
              min="0"
              step="0.01"
              value={draft.deliveryFee === 0 ? '' : draft.deliveryFee}
              placeholder="0.00"
              onChange={(e) => update({ deliveryFee: nonNegativeNumber(e.target.value) })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="deposit">已付订金</Label>
            <Input
              id="deposit"
              type="number"
              min="0"
              step="0.01"
              value={draft.deposit === 0 ? '' : draft.deposit}
              placeholder="0.00"
              onChange={(e) => update({ deposit: nonNegativeNumber(e.target.value) })}
            />
          </div>
          <div className="flex flex-col justify-center rounded-lg border p-3 space-y-1 sm:col-span-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">总金额（小写）</span>
              <span className="text-lg font-bold text-primary">{formatMoney(total)} 元</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">总金额（大写）</span>
              <span className="font-medium text-info">{moneyToChinese(total)}</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">未付金额</span>
              <span className="font-medium text-destructive">{formatMoney(unpaid)} 元</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">商品入库成本</span>
              <span className="font-medium">{formatMoney(productCost)} 元</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">固定成本（打包 30 + 配送 50）</span>
              <span className="font-medium">{formatMoney(fixedOrderCost)} 元</span>
            </div>
            <div className="flex items-center justify-between border-t pt-2 text-sm">
              <span className="font-medium">预计毛利 · 毛利率 {uncostedLineCount ? '待补成本' : `${grossMargin.toFixed(1)}%`}</span>
              <span className={`text-lg font-bold ${grossProfit < 0 ? 'text-destructive' : 'text-primary'}`}>
                {formatMoney(grossProfit)} 元
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              按订单总额减商品入库成本和每单固定打包费 30 元、配送费 50 元估算；{uncostedLineCount ? `还有 ${uncostedLineCount} 项商品未录入成本，毛利仅供参考。` : '商品成本已维护。'} 暂未计人工、税费等其他支出。
            </p>
          </div>
        </CardContent>
      </Card>

      {/* 底部备注条款（可编辑，保存后作用于所有销售单） */}
      <Card className="print:hidden">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">底部备注条款</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1.5">
          <Label>打印在销售单最下方的备注（每行一条，可自行修改）</Label>
          <Textarea
            value={footerNote}
            rows={3}
            placeholder="如：收货时请当场验货……"
            onChange={(e) => setFooterNoteState(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            修改后点"保存销售单 / 保存修改"即生效，并作为以后所有单据的默认条款。
          </p>
        </CardContent>
      </Card>

      {/* 打印临时容器 */}
      <div id="print-temp" className="hidden print:block">
        {printOrder ? <OrderDocument order={printOrder} /> : null}
      </div>
    </div>
  );
}
