import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Plus, Pencil, Trash2, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { isLocalDesktop } from '@/data/sharedSnapshot';
import { formatMoney } from '@/data/salesOrder';
import { IProduct, loadProducts, saveProduct, updateProduct, deleteProduct } from '@/data/products';

interface FormState {
  id: string;
  name: string;
  code: string;
  color: string;
  spec: string;
  unit: string;
  price: string;
  unitCost: string;
  supplier: string;
}

function emptyForm(): FormState {
  return { id: '', name: '', code: '', color: '', spec: '', unit: '', price: '', unitCost: '', supplier: '' };
}

export default function ProductsPage() {
  const navigate = useNavigate();
  const [products, setProducts] = useState<IProduct[]>(() => loadProducts());
  const [form, setForm] = useState<FormState>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [keyword, setKeyword] = useState('');

  const kw = keyword.trim().toLowerCase();
  const visibleProducts = kw
    ? products.filter((p) =>
        [p.name, p.code, p.color, p.spec, p.supplier]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(kw)
      )
    : products;

  const refresh = () => setProducts(loadProducts());

  const setField = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }));

  const startEdit = (p: IProduct) => {
    setEditingId(p.id);
    setForm({
      id: p.id,
      name: p.name,
      code: p.code || '',
      color: p.color || '',
      spec: p.spec || '',
      unit: p.unit || '',
      price: p.price ? String(p.price) : '',
      unitCost: p.unitCostKnown ? String(p.unitCost) : '',
      supplier: p.supplier || '',
    });
  };

  const startNew = () => {
    setEditingId(null);
    setForm(emptyForm());
  };

  const handleSave = () => {
    if (!form.name.trim()) {
      toast.error('请填写商品名称');
      return;
    }
    const product: IProduct = {
      id: editingId || `p-${Date.now().toString(36)}`,
      name: form.name.trim(),
      code: form.code.trim(),
      color: form.color.trim(),
      spec: form.spec.trim(),
      unit: form.unit.trim(),
      price: Math.max(0, Number(form.price) || 0),
      unitCost: Math.max(0, Number(form.unitCost) || 0),
      unitCostKnown: form.unitCost.trim() !== '',
      supplier: form.supplier.trim(),
    };
    if (editingId) {
      updateProduct(product);
      toast.success('商品已更新');
    } else {
      saveProduct(product);
      toast.success('商品已添加');
    }
    startNew();
    refresh();
  };

  const handleDelete = (id: string, name: string) => {
    if (!window.confirm(`确定删除库存商品「${name}」吗？`)) return;
    deleteProduct(id);
    toast.success('商品已删除');
    if (editingId === id) startNew();
    refresh();
  };

  const showPrice = form.price !== '';
  const showUnitCost = form.unitCost !== '';

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Button variant="ghost" size="icon" title="返回上一页" onClick={() => navigate(-1)}>
              <ArrowLeft className="h-5 w-5" />
            </Button>
            库存商品
          </CardTitle>
          {isLocalDesktop() && (
            <Button type="button" size="sm" variant="outline" onClick={startNew}>
              <Plus className="mr-1 h-4 w-4" /> 新增商品
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {/* 新增 / 编辑表单 */}
          {isLocalDesktop() && <div className="rounded-lg border p-3">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <p className="text-sm font-medium">
                {editingId ? `编辑商品「${form.name}」` : '添加库存商品'}
              </p>
              <p className="text-xs text-muted-foreground">入库成本只用于内部商品档案，不会打印到客户销售单</p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="space-y-1">
                <Label className="text-xs">名称 *</Label>
                <Input value={form.name} placeholder="如：UV高光单面" onChange={(e) => setField({ name: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">产品编号</Label>
                <Input value={form.code} placeholder="编号" onChange={(e) => setField({ code: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">颜色</Label>
                <Input value={form.color} placeholder="如：E0颗粒" onChange={(e) => setField({ color: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">规格型号</Label>
                <Input value={form.spec} placeholder="如：48尺" onChange={(e) => setField({ spec: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">供应商名称</Label>
                <Input value={form.supplier} placeholder="如：临沂福人板材" onChange={(e) => setField({ supplier: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">单位</Label>
                <Input value={form.unit} placeholder="如：张" onChange={(e) => setField({ unit: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">销售单价（元）</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={showPrice ? form.price : ''}
                  placeholder="0.00"
                  onChange={(e) => setField({ price: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">单位入库成本（元）</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={showUnitCost ? form.unitCost : ''}
                  placeholder="0.00"
                  onChange={(e) => setField({ unitCost: e.target.value })}
                />
              </div>
            </div>
            <div className="mt-3 flex gap-2">
              <Button type="button" size="sm" onClick={handleSave}>
                {editingId ? '保存修改' : '添加商品'}
              </Button>
              {(editingId || form.name || form.code || form.color || form.spec || form.unit || form.price || form.unitCost || form.supplier) && (
                <Button type="button" size="sm" variant="ghost" onClick={startNew}>
                  取消
                </Button>
              )}
            </div>
          </div>}

          {/* 搜索 */}
          {products.length > 0 && (
            <Input
              value={keyword}
              placeholder="按名称、编号、颜色、规格或供应商搜索"
              onChange={(e) => setKeyword(e.target.value)}
            />
          )}

          {/* 商品列表 */}
          {products.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {isLocalDesktop() ? '还没有库存商品，请先在上方添加。' : '暂无库存商品。'}
            </p>
          ) : visibleProducts.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              没有匹配「{keyword.trim()}」的商品，换个关键词试试。
            </p>
          ) : (
            <>
              <div className="space-y-2 sm:hidden">
                {visibleProducts.map((p) => (
                  <Card key={p.id}>
                    <CardContent className="space-y-3 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{p.name}</p>
                          <p className="mt-0.5 break-words text-xs text-muted-foreground">
                            {[p.code, p.color, p.spec, p.unit].filter(Boolean).join(' · ') || '暂无规格信息'}
                          </p>
                        </div>
                        {isLocalDesktop() && <div className="flex shrink-0 items-center gap-1">
                          <Button type="button" size="icon" variant="ghost" aria-label={`编辑${p.name}`} onClick={() => startEdit(p)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button type="button" size="icon" variant="ghost" aria-label={`删除${p.name}`} onClick={() => handleDelete(p.id, p.name)}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>}
                      </div>
                      <div className="grid grid-cols-2 gap-2 border-t pt-2 text-sm">
                        <div>
                          <p className="text-xs text-muted-foreground">销售单价</p>
                          <p className="font-medium">{formatMoney(p.price)} 元</p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">单位入库成本</p>
                          <p className="font-medium text-primary">{p.unitCostKnown ? `${formatMoney(p.unitCost ?? 0)} 元` : '未录入'}</p>
                        </div>
                        <div className="col-span-2">
                          <p className="text-xs text-muted-foreground">供应商</p>
                          <p className="font-medium">{p.supplier || '—'}</p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
              <div className="hidden overflow-x-auto sm:block">
              <table className="min-w-[820px] w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">名称</th>
                    <th className="py-2 pr-3 font-medium">编号</th>
                    <th className="py-2 pr-3 font-medium">颜色</th>
                    <th className="py-2 pr-3 font-medium">规格</th>
                    <th className="py-2 pr-3 font-medium">单位</th>
                    <th className="py-2 pr-3 font-medium">供应商</th>
                    <th className="py-2 pr-3 text-right font-medium">销售单价</th>
                    <th className="py-2 pr-3 text-right font-medium">单位入库成本</th>
                    {isLocalDesktop() && <th className="py-2 pl-3 text-right font-medium">操作</th>}
                  </tr>
                </thead>
                <tbody>
                  {visibleProducts.map((p) => (
                    <tr key={p.id} className="border-b last:border-0">
                      <td className="py-2 pr-3 font-medium">{p.name}</td>
                      <td className="py-2 pr-3 text-muted-foreground">{p.code || '—'}</td>
                      <td className="py-2 pr-3 text-muted-foreground">{p.color || '—'}</td>
                      <td className="py-2 pr-3 text-muted-foreground">{p.spec || '—'}</td>
                      <td className="py-2 pr-3 text-muted-foreground">{p.unit || '—'}</td>
                      <td className="py-2 pr-3 text-muted-foreground">{p.supplier || '—'}</td>
                      <td className="py-2 pr-3 text-right">{formatMoney(p.price)} 元</td>
                      <td className="py-2 pr-3 text-right font-medium text-primary">{p.unitCostKnown ? `${formatMoney(p.unitCost ?? 0)} 元` : '未录入'}</td>
                      {isLocalDesktop() && <td className="py-2 pl-3 text-right">
                        <div className="flex justify-end gap-1">
                          <Button type="button" size="icon" variant="ghost" title="编辑" onClick={() => startEdit(p)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button type="button" size="icon" variant="ghost" title="删除" onClick={() => handleDelete(p.id, p.name)}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      </td>}
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
